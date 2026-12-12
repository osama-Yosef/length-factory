# Contract: Firestore Access Matrix

ده المرجع لـ `firestore.rules`. كل صف هنا لازم يتغطّى بـ test في `functions/test/rules/` باستخدام `@firebase/rules-unit-testing`. الهدف إن كل الصلاحيات تتفحص في قاعدة البيانات نفسها (FR-045).

**الرموز**:

| الرمز | المعنى |
|:-:|:--|
| R | قراءة |
| W | كتابة |
| ⚙️ | Cloud Functions بس (قبل 2026-12-12، مابقاش مستخدم) |
| – | ممنوع |

## جدول الصلاحيات (Spark، 2026-12-12)

مفيش ⚙️ تاني: مفيش Cloud Functions. كل كتابة متعددة المستندات batch واحدة، وتفاصيلها في [client-writes.md](./client-writes.md). "🔗" = لازم المستندات المرتبطة تتكتب في نفس الـ batch، والـ rules بتتأكد بـ `getAfter()`.

| Path | زائر | عميل | عامل | مدير |
|:--|:-:|:-:|:-:|:-:|
| `users/{uid}` (نفسه) | – | R. create بروفايل عميل جديد بالظبط (رصيد 0). W على `name` و `phone`، و `signedOutAt`، و `pendingOrders` +1 🔗 طلب جديد | R | R/W |
| `users/{other}` | – | – | – | R. W على الاسم والموبايل، ودور الموظفين، والرصيد 🔗 حركة جديدة، و `isActive`/`verified` للعميل 🔗 حدث أمان |
| `models/{id}` | R لو `published` | R لو `published` | R لو `published` | R/W |
| `offers/{id}` | R لو نشط | R لو نشط | – | R/W (بالتحقق من الحقول) |
| `publicCatalog/current` | R | R | R | R/W |
| `carts/{uid}` | – | R/W (سلته بس) | – | R |
| `orders/{id}` | – | R لو بتاعه. create `awaiting_approval` من غير سعر 🔗 `pendingOrders` | **مفيش قراية**. update على حقول المراحل بس 🔗 نسخة المصنع | R. الموافقة 🔗 حركة + نسخة المصنع، والرفض، والإلغاء 🔗 حركة عكسية، والتسليم |
| `productionOrders/{id}` | – | – | R. المراحل بالترتيب، والتراجع 5 دقايق، والملاحظة 🔗 الطلب | R. create عند الموافقة (من غير أسعار)، delete عند التسليم أو الإلغاء |
| `ledger/{id}` | – | R لو بتاعه | – | R. create 🔗 الرصيد وحدث الأمان. مفيش تعديل ولا حذف |
| `securityEvents/*` | – | – | – | R. create بس |
| `counters/orders` | – | – | – | R. `next` +1 بس |
| `publicConfig/delivery` | R | R | `openOrders` ±1 | R/W |
| `settings/*` | – | – | – | R/W |
| `stats/*` *(legacy)* | – | – | – | R |
| `sessions/*`، `rateLimits/*`، `idempotency/*` | – | – | – | – |
| `products/*` و `payments/*` *(legacy)* | – | – | – | R |

**الجلسة**: أي طلب من عميل بيترفض لو `auth_time` أقدم من 30 يوم. وأي طلب من أي حد بيترفض لو التوكن اتعمل قبل `users/{uid}.signedOutAt`.

## تغييرات عن القواعد الحالية

1. **الرصيد**: نشيل كتابة العميل على `balance`. الرصيد بقى ⚙️ بس.
2. **المخزون**: نشيل تقليل `products.quantity` من العميل.
3. **الطلبات والعامل**: نشيل قراءة العامل لـ `orders`. العامل بيقرا `productionOrders` بس.
4. **إنشاء الطلب**: نشيل إنشاء العميل للطلب مباشرة. الطلب بيتعمل عن طريق `placeOrder` بس.
5. **التسجيل**: نشيل `allow create` على `users` من الـ client، لأن التسجيل بقى عن طريق `registerCustomer`.
6. **الحسابات الموقوفة**: كل `allow` للعميل والعامل بقى مشروط بـ `isActive == true`.

## Schema validation في القواعد

بنفحص شكل البيانات في المستندات اللي الـ client بيكتبها مباشرة:

- **`carts/{uid}`**:
  - `lines.size() <= 50`، و `updatedAt == request.time`.
  - مافيش حقول غير `lines` و `updatedAt`.
  - فحص كل سطر (`quantity` بين 1 و 999، وطول `note` ≤ 300) **مش في القواعد**، لأن Firestore rules مابتقدرش تلف على عناصر list. الفحص ده بيتم بـ `CartDocSchema` في `placeOrder` على السيرفر، والسعر بيتحسب هناك من جديد. فالسلة مش بيتوثق فيها أصلاً.
- **`offers/{id}`**: القاعدة بتخفي العروض اللي المدير قفلها (`isActive == false`) بس. تواريخ البداية والنهاية بيتأكد منها الموقع و `placeOrder`، لأن القاعدة لازم تتحقق من شروط الـ query نفسها.
- **`users/{uid}`**: صاحب الحساب يقدر يقرأ ملفه حتى لو موقوف، عشان التطبيق يعرض "الحساب موقوف". غير كده الحساب الموقوف مالوش أي صلاحية.
- **`models/{id}`** (المدير):
  - الحقول المطلوبة موجودة.
  - `thicknesses.size() >= 1`.
  - كل `priceCents` رقم صحيح موجب.
