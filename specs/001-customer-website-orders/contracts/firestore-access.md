# Contract: Firestore Access Matrix

ده المرجع لـ `firestore.rules`. كل صف هنا لازم يتغطّى بـ test في `functions/test/rules/` باستخدام `@firebase/rules-unit-testing`. الهدف إن كل الصلاحيات تتفحص في قاعدة البيانات نفسها (FR-045).

**الرموز**:

| الرمز | المعنى |
|:-:|:--|
| R | قراءة |
| W | كتابة |
| ⚙️ | Cloud Functions بس (Admin SDK، والقواعد مابتطبقش عليه) |
| – | ممنوع |

## جدول الصلاحيات

| Path | زائر | عميل | عامل | مدير |
|:--|:-:|:-:|:-:|:-:|
| `users/{uid}` (نفسه) | – | R، و W على `name` و `phone` بس | R | R/W |
| `users/{other}` | – | – | – | R. و W على `name` و `phone` و `role` بس (الرصيد ⚙️) |
| `models/{id}` | R لو `status=="published"` | R لو `published` | R لو `published` | R/W |
| `offers/{id}` | R لو نشط | R لو نشط | – | R/W |
| `carts/{uid}` | – | R/W (سلته بس، وبالـ schema) | – | R |
| `orders/{id}` | – | R لو `customerId == uid` | **–** | R. والكتابة ⚙️ |
| `productionOrders/{id}` | – | – | R | R. والكتابة ⚙️ |
| `ledger/{id}` | – | R لو `customerId == uid` | – | R. والكتابة ⚙️ |
| `sessions/{uid}` | – | R. و W على `lastSeenAt == request.time` بس | – | R |
| `settings/*` | – | – | – | R/W |
| `publicConfig/*` | – | R | R | R. والكتابة ⚙️ |
| `stats/*` | – | – | – | R. والكتابة ⚙️ |
| `securityEvents/*` | – | – | – | R. والكتابة ⚙️ |
| `rateLimits/*` و `idempotency/*` | – | – | – | – (⚙️ بس) |
| `products/*` و `payments/*` *(legacy)* | – | – | – | R |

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
