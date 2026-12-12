# Contract: Cloud Functions (Callable + Triggers)

> **Superseded 2026-12-12** by [client-writes.md](./client-writes.md) (Spark plan: no Cloud Functions). Kept for history.

**Region**: `europe-west1`. **Runtime**: Node.js 22، 2nd gen.

## الإعدادات المشتركة لكل Callable

| الإعداد | القيمة |
|:--|:--|
| App Check | `enforceAppCheck: true`، وبيرفض الطلب لو مافيش توكن صالح |
| Auth | لازم المستخدم يكون مسجّل دخول، إلا `registerCustomer` |
| `users/{uid}.isActive` | لازم تكون `true` |
| Input | بيتفحص بـ Zod schema من `packages/shared`. أي حقل زيادة بيترفض (`.strict()`) |
| Rate limit | لكل uid، وكمان لكل IP في `registerCustomer` |

### الأخطاء

أي خطأ بيرجع `HttpsError(code, messageAr, { reason })`. الـ `reason` ثابت ومن الجدول ده بس، ومافيش stack traces ولا تفاصيل داخلية (FR-048).

| `reason` | امتى بيرجع |
|:--|:--|
| `UNAUTHENTICATED` | المستخدم مش مسجّل دخول |
| `FORBIDDEN` | المستخدم مالوش صلاحية على العملية |
| `ACCOUNT_SUSPENDED` | الحساب موقوف |
| `INVALID_INPUT` | المدخلات مخالفة للـ schema |
| `RATE_LIMITED` | عدّى حد المحاولات |
| `NOT_FOUND` | العنصر مش موجود |
| `OPTION_UNAVAILABLE` | تخانة أو لون أو موديل اتقفل |
| `OFFER_EXPIRED` | العرض خلص |
| `PRICE_CHANGED` | السعر اتغيّر |
| `INVALID_TRANSITION` | انتقال حالة مش مسموح |
| `STEP_OUT_OF_ORDER` | مرحلة اتطلبت قبل اللي قبلها |
| `UNDO_WINDOW_EXPIRED` | فاتت فترة التراجع |
| `WEAK_PASSWORD` | كلمة المرور ضعيفة |
| `BREACHED_PASSWORD` | كلمة المرور مسرّبة |
| `EMAIL_IN_USE_OR_INVALID` | رسالة عامة، ومابتقولش إذا كان الإيميل موجود أو لأ |

---

## Customer

### `registerCustomer`

**Auth**: مش مطلوب. App Check مطلوب، ومعاه reCAPTCHA Enterprise.

**Input**:

```ts
{ name: string(2..60), phone: /^01[0125]\d{8}$/, email: email, password: string(8..128) }
```

**Steps**:
1. يتأكد من قوة كلمة المرور، ويفحصها على HIBP بطريقة k-anonymity.
2. يعمل الحساب بـ `admin.auth().createUser`.
3. يعمل `users/{uid}` بـ `{ role: "customer", verified: false, isActive: true, balanceCents: 0, ... }`.
4. يكتب `securityEvents: register`.

**Output**: `{ ok: true }`. الموقع بعد كده يعمل `signInWithEmailAndPassword`.

**Rate limit**: 5 لكل IP في الساعة، و 3 لكل جهاز في الساعة.

### `placeOrder` (FR-012..FR-021, FR-006)

**Input**:

```ts
{ idempotencyKey: uuid, customerNote?: string(..1000), expectedTotalCents: int }
```

**Steps**: الكل في transaction واحدة، والسلة بتتقري من `carts/{uid}` على السيرفر.
1. لو `idempotency/{uid}_{key}` موجود، يرجع نفس النتيجة اللي اترجعت قبل كده (FR-017).
2. يقرا السلة ويرفض لو فاضية.
3. لكل سطر:
   - يقرا الموديل والعرض.
   - يتأكد إن الموديل `published`، وإن الخيارات `isActive`، وإن العرض نشط.
   - يحسب السعر بـ `packages/shared/pricing`.
4. لو `totalCents != expectedTotalCents`، يرجع `PRICE_CHANGED` ومعاه `{ totalCents, lines }`. الموقع يعرضهم على العميل ويطلب منه يأكد تاني.
5. يقرا `stats/production` و `settings/delivery`، ويحسب `estimatedDays` و `estimatedReadyDate`.
6. يعمل `orders/{id}` بحالة حسب العميل:
   - **عميل `verified`**: الحالة `in_production`. يزوّد `balanceCents`، ويكتب `ledger: order_charge`، ويعمل `productionOrders/{id}`، ويزوّد `openOrders`.
   - **عميل غير `verified`**: الحالة `awaiting_approval`، ومافيش أي حركة على الحساب ولا على التصنيع.
7. يفضّي السلة، ويكتب سجل الـ idempotency.

**Output**:

```ts
{ orderId, orderNumber, status, totalCents, estimatedDays, estimatedReadyDate }
```

**Rate limit**: 10 لكل uid في الساعة.

### `signOutEverywhere` (FR-004)

**Input**: `{}`

يعمل `revokeRefreshTokens(uid)`، ويكتب `securityEvents`.

**Output**: `{ ok: true }`

---

## Admin

كل الـ callables دي بترفض أي حد مش `role == "admin"`.

### المدفوعات والرصيد

| Function | Input | Effect |
|:--|:--|:--|
| `recordPayment` | `{ customerId, amountCents: int>0, note?: string(..300), idempotencyKey }` | في transaction: يكتب `ledger: payment (−)`، ويحدّث `balanceCents` و `totalPaidCents`، ويكتب `securityEvents: payment_recorded` (FR-023) |
| `adjustBalance` | `{ customerId, amountCents: int≠0, reason: string(3..300), idempotencyKey }` | يكتب `ledger: adjustment`، وده إجباري يكون ليه سبب (Acceptance 6.3) |

### الطلبات

| Function | Input | Effect |
|:--|:--|:--|
| `approveOrder` | `{ orderId }` | ينقل الطلب من `awaiting_approval` لـ `in_production`، ويعمل `order_charge` و `productionOrders`. لو العميل مش موثّق، يخليه `verified=true` (FR-006). ويحسب تقدير التسليم من جديد |
| `rejectOrder` | `{ orderId, reason: string(3..300) }` | ينقل الطلب من `awaiting_approval` لـ `rejected`، ومن غير أي حركة على الحساب (FR-006a) |
| `cancelOrder` | `{ orderId, reason }` | يلغي الطلب من `awaiting_approval` أو `in_production` أو `ready`. لو الطلب كان اتحسب على العميل، يكتب `order_reversal`. ويمسح `productionOrders` ويقلل `openOrders` (FR-034) |
| `markDelivered` | `{ orderId }` | ينقل الطلب من `ready` لـ `delivered` |

### العملاء

| Function | Input | Effect |
|:--|:--|:--|
| `setCustomerVerified` | `{ customerId, verified: bool }` | يغيّر توثيق العميل |
| `setCustomerActive` | `{ customerId, active: bool }` | لما يكون `false`: يعطّل الحساب في Auth، ويعمل revoke للجلسات، ويكتب الحدث (FR-031). والطلبات المفتوحة بتفضل زي ما هي |

### الصور والكتالوج

| Function | Input | Effect |
|:--|:--|:--|
| `getUploadSignature` | `{ purpose: "base" \| "mask" \| "combo" \| "gallery" \| "offer", modelId? }` | يرجع `{ signature, timestamp, apiKey, folder, publicIdPrefix }` لرفع موقّع على Cloudinary. التوقيع صالح 10 دقايق بس |
| `revalidateCatalog` | `{ tags: string[] }` | يتنادى تلقائي من trigger. بيبعت للموقع على `/api/revalidate` ومعاه سر مشترك من Secret Manager |

> كتابة `models` و `offers` بتتم مباشرة من تطبيق المدير بالقواعد. الـ triggers بتسجل `price_change` وبتعمل revalidate.

---

## Worker

### `advanceProductionStep` (FR-038, FR-039)

**Input**:

```ts
{ orderId, step: "cut" | "weld" | "paint" }
```

**Rules**:
- **الترتيب**: `weld` محتاج `cutAt`، و `paint` محتاج `weldedAt`. لو اتطلبت مرحلة قبل اللي قبلها، يرجع `STEP_OUT_OF_ORDER`.
- **التكرار**: لو المرحلة متسجلة بالفعل، يرجع النتيجة الحالية من غير ما يغيّر حاجة (idempotent). ده بيضمن إن لو عاملين داسوا في نفس الوقت، أول واحد بس هو اللي يتسجل.

**Effect**: في transaction واحدة:
- يحدّث `orders.production` و `productionOrders.production` و `stage` و `lastStep`.
- لو المرحلة `paint`: الطلب يبقى `ready`، و `readyAt` يتسجل، و `productionOrders` يتمسح، و `openOrders` يقل.

**Output**: `{ stage | "ready" }`

### `undoProductionStep` (FR-039)

**Input**: `{ orderId }`

**Rules**:
- آخر مرحلة بس هي اللي ينفع تتلغي، وخلال 5 دقايق من تسجيلها.
- العامل اللي سجّلها أو المدير بس هو اللي يقدر يلغيها.
- لو المرحلة `paint`، يرجّع `productionOrders` تاني ويرجّع الطلب لـ `in_production`.

**Errors**: `UNDO_WINDOW_EXPIRED` و `FORBIDDEN`.

### `setWorkerNote`

**Input**: `{ orderId, note: string(..500) }`

يحدّث `productionOrders.workerNote`، وينسخه لـ `orders.workerNote`.

---

## Triggers و Scheduled

| Name | Trigger | Effect |
|:--|:--|:--|
| `onModelWrite` | `models/{id}` write | لو سعر تخانة أو زيادة لون اتغيّرت، يكتب `securityEvents: price_change`. وينادي `revalidateCatalog(["catalog", "model:{slug}"])` |
| `onOfferWrite` | `offers/{id}` write | ينادي `revalidateCatalog(["offers"])` |
| `onProductionStatsWrite` | `stats/production` write | يحسب `publicConfig/delivery.estimatedDays` |
| `expireInactiveSessions` | كل يوم 03:00 Africa/Cairo | يعمل revoke للي `sessions.lastSeenAt` بتاعه أقدم من 30 يوم |
| `expireOffers` | كل ساعة | يعمل revalidate للعروض اللي انتهت |
| `beforeUserSignedIn` | Identity Platform blocking | يرفض أي حساب `isActive == false`، ويسجل `login_success` |
| `onAuthFailure` | Cloud Logging sink | يحوّل فشل الدخول لأحداث `login_failure`، ومعاها `ipHash` |
