# Data Model: موقع العملاء وتطوير تطبيق الإدارة وشاشة التصنيع

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md) | **Date**: 2026-12-10

قاعدة البيانات Cloud Firestore، في نفس مشروع `length-factory`.

- الفلوس بتتخزن **بالقروش كأرقام صحيحة**: `int`، يعني 150 جنيه = `15000`. ده عشان نتجنب أخطاء الكسور العشرية. البيانات القديمة بالجنيه (`double`) بتتحوّل في الترحيل.
- الأوقات كلها `Timestamp` بتوقيت UTC، وبتتعرض بتوقيت `Africa/Cairo`.

**الرموز في عمود "يكتب"**:

| الرمز | المعنى |
|:-:|:--|
| ✅ | مسموح |
| – | ممنوع |
| ⚙️ | Cloud Functions بس |

---

## Collections overview

| Collection | الغرض | يقرأ | يكتب |
|:--|:--|:--|:--|
| `users/{uid}` | ملف المستخدم والرصيد | صاحبه، والمدير | صاحبه (`name` و `phone` بس)، والمدير (`role` و `isActive` و `verified` بس) ⚙️. الرصيد ⚙️ بس |
| `models/{modelId}` | الموديل بتخاناته وألوانه | أي حد (منشور)، والمدير (الكل) | المدير |
| `offers/{offerId}` | عروض وباكدجات | أي حد (نشطة)، والمدير (الكل) | المدير |
| `carts/{uid}` | سلة العميل | صاحبها | صاحبها |
| `orders/{orderId}` | الطلب الكامل بالأسعار | صاحبه، والمدير | ⚙️ |
| `productionOrders/{orderId}` | نسخة من الطلب للتصنيع من غير أسعار | العامل، والمدير | ⚙️ |
| `ledger/{entryId}` | حركات الحساب، وماينفعش تتعدّل | صاحبها، والمدير | ⚙️ |
| `sessions/{uid}` | آخر نشاط (لحد الخمول) | صاحبها | صاحبها (`lastSeenAt` بس) |
| `settings/delivery` | معادلة التسليم | المدير | المدير |
| `publicConfig/delivery` | المدة المتوقعة المعروضة | أي حد مسجّل | ⚙️ |
| `stats/production` | عدّادات التصنيع | المدير | ⚙️ |
| `securityEvents/{id}` | سجل الأمان | المدير | ⚙️ |
| `rateLimits/{key}` | عدّادات تحديد المحاولات | – | ⚙️ |
| `idempotency/{uid_key}` | منع تكرار الطلب | – | ⚙️ |
| `products/{id}` *(legacy)* | منتجات النظام القديم | المدير | – (للقراءة بس) |
| `payments/{id}` *(legacy)* | دفعات النظام القديم | المدير | – (بتتنقل لـ `ledger`) |

---

## `users/{uid}`

حقول موجودة بالفعل، وحقول جديدة جنبها `(new)`.

| Field | Type | Notes |
|:--|:--|:--|
| `name` | string | 2 لـ 60 حرف |
| `phone` | string | 11 رقم مصري `^01[0125]\d{8}$` |
| `email` | string | lowercase، ومش بيتعرض لحد غير صاحبه والمدير (FR-044) |
| `role` | `admin` \| `customer` \| `worker` | |
| `isActive` | bool | `false` معناها الحساب موقوف (FR-031) |
| `verified` (new) | bool | للعملاء بس، والافتراضي `false` (FR-006) |
| `verifiedAt` (new) | Timestamp? | |
| `balanceCents` (new) | int | الباقي = مجموع الحركات. بيحل محل `balance` |
| `totalChargedCents` (new) | int | إجمالي الطلبات |
| `totalPaidCents` (new) | int | إجمالي المدفوع والتسويات اللي قللت الدين |
| `createdAt` | Timestamp | |

**Invariant**:
- `balanceCents == totalChargedCents - totalPaidCents`
- `balanceCents` = مجموع `ledger.amountCents` للعميل ده.

**Display**: لو `balanceCents <= 0`، الموقع يعرض "الحساب خالص".

---

## `models/{modelId}`

| Field | Type | Notes |
|:--|:--|:--|
| `name` | string | مثلاً "طوله ساقط"، 2 لـ 80 حرف |
| `nameLower` | string | للبحث |
| `type` | string | نوع الموديل، للفلترة (FR-011) |
| `description` | string | 2000 حرف بالكتير |
| `slug` | string | فريد، ومستخدم في رابط الموقع `/models/{slug}` |
| `status` | `draft` \| `published` \| `hidden` | الموقع بيعرض `published` بس (FR-010) |
| `baseImage` | ImageRef | الصورة الأساسية بلون محايد |
| `bodyMask` | ImageRef | ماسك الجسم |
| `accessoryMask` | ImageRef | ماسك الكماليات |
| `gallery` | ImageRef[] | صور إضافية، 8 بالكتير |
| `thicknesses` | ThicknessOption[] | واحدة على الأقل |
| `bodyColors` | ColorOption[] | واحد على الأقل |
| `accessoryColors` | ColorOption[] | واحد على الأقل |
| `comboImages` | map<`{bodyColorId}__{accessoryColorId}`, ImageRef> | صور حقيقية اختيارية لتركيبات معينة (Clarification Q2) |
| `sortOrder` | int | |
| `createdAt`, `updatedAt` | Timestamp | |

**ThicknessOption**: `{ id: string, label: string /* "1.5 مم" */, valueMm: number, priceCents: int (>0), isActive: bool }`

**ColorOption**: `{ id: string, name: string /* "أسود مطفي" */, hex: string /* #RRGGBB */, surchargeCents: int (>=0, 0 = عادي), isActive: bool }`

**ImageRef**: `{ publicId: string, width: int, height: int }`. ده Cloudinary public id، والرابط بيتبني عند العرض.

**Validation**:
- `baseImage` و `bodyMask` و `accessoryMask` لازم يكونوا بنفس المقاس، عشان الماسك ينطبق صح على الصورة.
- الـ IDs جوه كل مصفوفة لازم تكون فريدة.
- الخيار المقفول مايتمسحش. بيتعلّم `isActive=false`، عشان الطلبات القديمة اللي فيها الخيار ده تفضل معروضة صح.

**Pricing (FR-009)**:

```
unitPrice = thickness.priceCents + bodyColor.surchargeCents + accessoryColor.surchargeCents
```

---

## `offers/{offerId}`

| Field | Type | Notes |
|:--|:--|:--|
| `kind` | `discount` \| `bundle` | |
| `title` | string | |
| `image` | ImageRef? | |
| `startsAt`, `endsAt` | Timestamp | الشرط `startsAt < endsAt` |
| `isActive` | bool | قفل يدوي |
| **discount:** `modelIds` | string[] | الموديلات اللي عليها الخصم |
| **discount:** `discountType` | `percent` \| `amount` | |
| **discount:** `value` | int | percent من 1 لـ 90، و amount بالقروش لكل وحدة |
| **bundle:** `items` | `{ modelId, quantity }[]` | 2 لـ 10 بنود |
| **bundle:** `bundlePriceCents` | int | سعر الباكدج كله، والعميل بيختار التخانة والألوان |
| **bundle:** `allowSurcharges` | bool | الافتراضي `true`: زيادات الألوان المميزة بتتضاف على سعر الباكدج |

**State**: العرض يبقى "نشط" لما `isActive && startsAt <= now < endsAt`.

**Rules**:
- عرض واحد بس على السطر الواحد.
- لو فيه أكتر من خصم على نفس الموديل، يتطبق الأكبر لصالح العميل.

---

## `carts/{uid}`

ده مستند واحد للعميل، ومش بنثق في الأسعار اللي جواه (FR-014, FR-016).

```
{
  lines: CartLine[] (max 50),
  updatedAt: Timestamp
}

CartLine =
  { lineId, kind: "model", modelId, thicknessId, bodyColorId, accessoryColorId, quantity (1..999), note? (<=300) }
| { lineId, kind: "bundle", offerId, selections: [{ modelId, thicknessId, bodyColorId, accessoryColorId }], quantity (1..99), note? }
```

**Line identity (Acceptance 1.7)**:
- لو العميل ضاف نفس التركيبة (`modelId` + `thicknessId` + `bodyColorId` + `accessoryColorId`)، الكمية تتجمع على نفس السطر.
- لو أي جزء فيها مختلف، يبقى سطر جديد.

---

## `orders/{orderId}`

بيتعمل بس عن طريق `placeOrder`.

| Field | Type | Notes |
|:--|:--|:--|
| `orderNumber` | string | قصير ومقروء، زي `LF-24117`. بيتعمل من عداد في transaction |
| `customerId` | uid | |
| `customerName`, `customerPhone` | string | نسخة ثابتة وقت الطلب |
| `lines` | OrderLine[] | |
| `subtotalCents`, `discountCents`, `totalCents` | int | |
| `customerNote` | string? | 1000 حرف بالكتير |
| `status` | OrderStatus | تحت |
| `production` | `{ cutAt?, cutBy?, weldedAt?, weldedBy?, paintedAt?, paintedBy? }` | `*By` = `{ uid, name }` |
| `estimatedDays` | int | من 3 لـ 8 |
| `estimatedReadyDate` | Timestamp | |
| `rejectionReason` | string? | |
| `cancelReason` | string? | |
| `idempotencyKey` | string | |
| `createdAt`, `approvedAt?`, `readyAt?`, `deliveredAt?`, `cancelledAt?` | Timestamp | |
| `legacy` | bool? | `true` للطلبات اللي اتنقلت من النظام القديم |

**OrderLine** (نسخة ثابتة، FR-018):

```
{
  lineId, kind: "model" | "bundle",
  modelId, modelName, type,
  thickness: { id, label, priceCents },
  bodyColor: { id, name, hex, surchargeCents },
  accessoryColor: { id, name, hex, surchargeCents },
  quantity,
  unitPriceCents,          // thickness + surcharges
  discountCents,           // لكل السطر
  lineTotalCents,
  offer?: { offerId, title, kind },
  bundleItems?: [ { modelId, modelName, thickness, bodyColor, accessoryColor, quantity } ],
  imagePublicId,           // صورة التركيبة لو موجودة، وإلا الصورة الأساسية
  note?
}
```

### OrderStatus: الانتقالات

```
            (عميل غير موثّق)
placeOrder ─────────────────► awaiting_approval ──reject──► rejected
    │                                │
    │ (عميل موثّق)                    │ approve
    ▼                                ▼
in_production ◄──────────────────────┘
    │  production.cutAt → weldedAt → paintedAt  (بالترتيب، FR-038)
    ▼
  ready ──markDelivered──► delivered

cancel: مسموح من awaiting_approval أو in_production أو ready → cancelled (المدير بس، FR-034)
```

**اللي بيظهر للعميل** (`in_production` بتتعرض بالمرحلة):

| الحالة | العرض |
|:--|:--|
| `awaiting_approval` | بانتظار موافقة المصنع |
| `in_production` ومافيش `cutAt` | مستلم، في التقطيع |
| `cutAt` من غير `weldedAt` | في اللحام |
| `weldedAt` من غير `paintedAt` | في الرش |
| `ready` | جاهز للتسليم |
| `delivered` | اتسلم |
| `rejected` و `cancelled` | مرفوض أو ملغي، ومعاه السبب |

**Payment status** بيتحسب وقت العرض، ومش بيتخزن، لأن الدفعات بتتسجل على الحساب كله مش على طلب معين:
- **مدفوع**: `balanceCents <= 0`.
- **مدفوع جزئياً**: لو فيه دفعات والرصيد لسه موجب.
- **مش مدفوع**: غير كده.

---

## `productionOrders/{orderId}`

نسخة من الطلب من غير أي أسعار (FR-037). الـ Functions بس هي اللي بتكتبها.

| Field | Type |
|:--|:--|
| `orderNumber`, `customerName` | string |
| `lines` | `{ modelName, thicknessLabel, bodyColor: {name, hex}, accessoryColor: {name, hex}, quantity, note? }[]`. الباكدج بيتفك لسطوره |
| `customerNote` | string? |
| `workerNote` | string? | العامل يكتبه، والمدير يقراه |
| `production` | زي `orders.production` |
| `queuedAt` | Timestamp | ترتيب الطابور، الأقدم الأول (FR-036) |
| `stage` | `cutting` \| `welding` \| `painting` | |
| `lastStep` | `{ step, at, by } ?` | للتراجع خلال 5 دقايق (FR-039) |

**Lifecycle**:
- المستند **بيتعمل** لما الطلب يدخل `in_production`.
- **بيتمسح** لما الطلب يتعلّم `ready`، أو يتلغى (FR-040 وحالة طرفية "طلب اتلغى وهو في التصنيع").

**ممنوع** يكون فيه أي حقل سعر أو رصيد أو `customerId` أو موبايل.

---

## `ledger/{entryId}`

حركات مش بتتعدّل ولا بتتمسح (FR-023).

| Field | Type | Notes |
|:--|:--|:--|
| `customerId` | uid | |
| `type` | `order_charge` \| `payment` \| `adjustment` \| `order_reversal` | |
| `amountCents` | int | موجب يعني بيزوّد الدين، وسالب يعني بيقلله |
| `orderId` | string? | لـ `order_charge` و `order_reversal` |
| `reason` | string | إجباري لـ `adjustment`، من 3 لـ 300 حرف |
| `note` | string? | |
| `actor` | `{ uid, name, role }` | |
| `balanceAfterCents` | int | |
| `createdAt` | Timestamp | |

| النوع | امتى بيتكتب | الإشارة |
|:--|:--|:-:|
| `order_charge` | الطلب دخل `in_production` (FR-020) | + |
| `payment` | المدير سجّل دفعة | − |
| `adjustment` | تسوية يدوية | ± |
| `order_reversal` | الطلب اتلغى بعد ما اتحسب على العميل | − |

كل حركة بتتكتب في **نفس الـ transaction** اللي بيعدّل `users/{uid}`.

---

## `settings/delivery` و `publicConfig/delivery` و `stats/production`

- **`settings/delivery`**: `{ baseDays: 3, maxDays: 8, ordersPerExtraDay: 5, weekendDays: [5] /* Friday */, timezone: "Africa/Cairo" }`
- **`stats/production`**: `{ openOrders: int, overCapacity: bool, updatedAt }`
- **`publicConfig/delivery`**: `{ estimatedDays: int, updatedAt }`. القيمة دي بس اللي بتوصل للعميل.

**المعادلة (R10)**:

```
estimatedDays = clamp(baseDays + floor(openOrders / ordersPerExtraDay), baseDays, maxDays)
```

`estimatedReadyDate` بيتحسب بأيام الشغل.

---

## `sessions/{uid}`

`{ lastSeenAt: Timestamp }`. الموقع بيحدّثه مرة كل 24 ساعة بالكتير.

- القواعد بتسمح لصاحبه يكتب `lastSeenAt` بس، وبقيمة `request.time`.
- فيه job يومية بتعمل revoke للحسابات اللي فاتت عليها 30 يوم.

---

## `securityEvents/{id}`

```
{ type, actor?: {uid, role}, targetUid?, ipHash?, userAgent?, details: map, createdAt }
```

`ipHash` = SHA-256 لعنوان الـ IP مع salt، فالـ IP نفسه مش بيتخزن.

**أنواع الأحداث**:

| المجموعة | الأنواع |
|:--|:--|
| الحساب | `register`، `login_success`، `login_failure`، `password_reset_requested`، `sign_out_everywhere` |
| الفلوس | `balance_change`، `payment_recorded`، `adjustment` |
| الكتالوج | `price_change`، `offer_change` |
| حالة العميل | `customer_suspended`، `customer_reactivated`، `customer_verified` |
| الطلبات | `order_approved`، `order_rejected`، `order_cancelled` |
| حماية | `rate_limited`، `app_check_failed` |

**Retention**: 365 يوم بـ Firestore TTL على `expireAt`.

---

## Indexes (additions)

| Collection | Fields |
|:--|:--|
| `models` | `status` ASC, `sortOrder` ASC |
| `models` | `status` ASC, `type` ASC, `sortOrder` ASC |
| `offers` | `isActive` ASC, `endsAt` ASC |
| `orders` | `customerId` ASC, `createdAt` DESC *(موجود)* |
| `orders` | `status` ASC, `createdAt` DESC |
| `productionOrders` | `queuedAt` ASC |
| `ledger` | `customerId` ASC, `createdAt` DESC |
| `securityEvents` | `type` ASC, `createdAt` DESC |
