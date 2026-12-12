# Client writes (Spark plan) — T130

بيحل محل [callable-functions.md](./callable-functions.md). مفيش Cloud Functions: كل عملية بقت **batched write واحدة** من جهاز المستخدم، والـ Firestore rules بتتحقق منها. أي عملية فيها أكتر من مستند بتربط المستندات ببعض بحقل (`lastLedgerId`، `lastOrderId`، `chargeLedgerId`…)، والـ rules بتستخدم `getAfter()` / `existsAfter()` عشان تتأكد إن الأجزاء كلها في نفس الـ batch ومتطابقة.

## قواعد عامة

| القاعدة | التفاصيل |
|:--|:--|
| التوقيت | كل `createdAt` / `at` لازم يساوي `request.time` (`serverTimestamp()`) |
| الفاعل | `actor.uid == request.auth.uid`، والدور من `users/{uid}` |
| الجلسة (العميل) | `auth_time` أحدث من 30 يوم، وأحدث من `users/{uid}.signedOutAt` لو موجود. الموظفين: `signedOutAt` بس |
| الحساب الموقوف | `isActive == false` → مفيش أي صلاحية غير قراية بروفايله |
| الفلوس | بالقروش، أرقام صحيحة. الرصيد بيتغير **بس** مع حركة جديدة في `ledger` في نفس الـ batch |
| التكرار | id المستند = مفتاح التكرار (UUID من الجهاز)، والإنشاء بيفشل لو موجود |

## العميل (الموقع)

### التسجيل (كان `registerCustomer`)
1. `createUserWithEmailAndPassword` (Firebase Auth).
2. `users/{uid}` create: `name`، `phone`، `email == token.email`، `role: 'customer'`، `isActive: true`، `verified: false`، `balanceCents/totalChargedCents/totalPaidCents: 0`، `pendingOrders: 0`، `createdAt`. أي حقل تاني مرفوض.

### الطلب (كان `placeOrder`) — batch
| المستند | الكتابة | الـ rules |
|:--|:--|:--|
| `orders/{key}` | create | `customerId == uid`، `status: 'awaiting_approval'`، `customerName/customerPhone` = البروفايل، `lines` من 1 لـ 50 (اختيارات بس)، `estimatedTotalCents`، `estimatedDays`، `customerNote?`، `createdAt`. **مفيش أي حقل سعر نهائي** (`totalCents`، `unitPriceCents` على مستوى الطلب) |
| `users/{uid}` | update | `pendingOrders + 1`، و `lastOrderId == key`. غير الموثّق: `pendingOrders ≤ 3` |
| `carts/{uid}` | set | `lines: []` |

الأسماء جوه `lines` مكتوبة من الجهاز، فتطبيق المدير **مابيعتمدش عليها**: بيعرض ويسعّر من الكتالوج بالـ ids.

### الخروج من كل الأجهزة (كان `signOutEverywhere`)
`users/{uid}` update: `signedOutAt == request.time` بس.

## المدير (التطبيق)

### الموافقة (كان `approveOrder`) — batch
| المستند | الكتابة |
|:--|:--|
| `orders/{id}` | `status: 'in_production'`، `orderNumber`، `lines` (snapshot بالأسعار من الكتالوج)، `subtotalCents/discountCents/totalCents`، `approvedAt`، `approvedBy`، `chargeLedgerId` |
| `ledger/{chargeLedgerId}` | `type: 'order_charge'`، `amountCents == totalCents`، `orderId` |
| `users/{customer}` | الرصيد والمجاميع، `lastLedgerId`، `pendingOrders - 1`، `verified: true` |
| `productionOrders/{id}` | نسخة من غير أسعار |
| `counters/orders` | `next + 1` |
| `publicConfig/delivery` | `openOrders + 1` |
| `securityEvents/{chargeLedgerId}` | `type: 'order_approved'` |

**الـ rules**: الانتقال `awaiting_approval → in_production`، و `getAfter(ledger/chargeLedgerId).amountCents == totalCents`، و `existsAfter(productionOrders/id)`.

`AutoApprover` بيعمل نفس الـ batch جوه transaction للعملاء الموثّقين، والـ rules بترفض الموافقة التانية لو جهازين حاولوا مع بعض (الحالة اتغيرت).

### الرفض / الإلغاء / التسليم
- **رفض**: `awaiting_approval → rejected` + `rejectionReason`، و `pendingOrders - 1`، وحدث.
- **إلغاء**: لو مدفوع (`in_production`/`ready`) → حركة `order_reversal` = `-totalCents` (`reversalLedgerId`)، ولو في المصنع → حذف `productionOrders/{id}` و `openOrders - 1`. ولو بانتظار الموافقة → `pendingOrders - 1`.
- **تسليم**: `ready → delivered` + `deliveredAt`.

### الدفعة / التسوية (كانوا `recordPayment` / `adjustBalance`) — batch
`ledger/{key}` (`payment` سالب، أو `adjustment` بسبب ≥ 3 حروف) + `users/{customer}` (رصيد ومجاميع و `lastLedgerId == key`) + `securityEvents/{key}`.

**الـ rules على `users`**: `balanceCents` الجديد = القديم + `getAfter(ledger/lastLedgerId).amountCents`، والحركة جديدة (`!exists` قبل الـ batch)، وعميلها هو نفس المستند.

### حالة العميل (كانوا `setCustomerActive` / `setCustomerVerified`)
`users/{customer}`: `isActive` أو `verified` + `lastEventId`، و `existsAfter(securityEvents/lastEventId)`.

### الكتالوج والعروض
كل حفظ لموديل أو عرض = batch: المستند نفسه + `publicCatalog/current` (الموديلات المنشورة والعروض الشغالة) + حدث `price_change` / `offer_change`. الـ rules بتتحقق من حقول العرض (النوع، النسبة 1–90، `startsAt < endsAt`، عدد الموديلات).

## العامل (شاشة المصنع)

### مرحلة (كان `advanceProductionStep`) — batch
| المستند | الكتابة |
|:--|:--|
| `productionOrders/{id}` | `production.{cutAt,weldedAt,paintedAt}` + `{cutBy,…}`، `lastStep`، `stage`، `updatedAt` |
| `orders/{id}` | update من غير قراية: `production`، `lastStep` (و `status: 'ready'` + `readyAt` لو رش) |

الرش: `productionOrders/{id}` بيتمسح بدل التحديث، و `publicConfig/delivery.openOrders - 1`.

**الـ rules**: مرحلة واحدة بس بتتضاف، بالترتيب (لحام بعد تقطيع، ورش بعد لحام)، و `at == request.time`، و `by.uid == uid`. والعامل مالوش أي قراية في `orders`.

### تراجع (كان `undoProductionStep`)
آخر مرحلة بس، خلال 5 دقايق من `at`، ونفس العامل أو مدير. التراجع عن الرش بيرجّع `productionOrders/{id}` و `openOrders + 1` و `status: 'in_production'`.

### ملاحظة العامل (كان `setWorkerNote`)
`productionOrders/{id}.workerNote` و `orders/{id}.workerNote` (≤ 500 حرف).

## رفع الصور (كان `getUploadSignature`)
`POST https://<worker>/sign` بـ `Authorization: Bearer <Firebase ID token>`، والبودي `{ purpose: 'model' | 'offer', modelId? }`. الـ Worker بيتحقق من التوكن ومن `users/{uid}.role == 'admin'`، ويرجّع `{ signature, apiKey, cloudName, folder, publicId, timestamp, expiresAt }`.
