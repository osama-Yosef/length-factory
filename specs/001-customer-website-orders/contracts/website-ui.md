# Contract: Website routes, UI states and message formats

## الصفحات

الموقع كله بالعربي ومن اليمين للشمال (`<html lang="ar" dir="rtl">`).

### الصفحات العامة

الصفحات دي بتترندر على السيرفر بـ ISR، وبتتحدّث لما المدير يعدّل الكتالوج (revalidate بـ tags).

| Route | المحتوى |
|:--|:--|
| `/` | Hero متحرك، والموديلات المميزة، والعروض النشطة، ومدة التسليم الحالية |
| `/models` | كل الموديلات، ومعاها بحث وفلترة بالنوع (FR-011) |
| `/models/[slug]` | صفحة الموديل: المعاينة الملوّنة، والتخانات، والألوان بزياداتها، والكمية، وتفصيل السعر، وزرار الإضافة للسلة |
| `/offers` | العروض والباكدجات |

### صفحات الدخول

| Route | المحتوى |
|:--|:--|
| `/login` | تسجيل الدخول |
| `/register` | حساب جديد |
| `/reset-password` | تغيير كلمة المرور |

### صفحات العميل

الصفحات دي محتاجة تسجيل دخول، وبتتحدّث لحظياً من Firestore.

| Route | المحتوى |
|:--|:--|
| `/cart` | السلة، والإجمالي، ومدة التسليم، وزرار التأكيد |
| `/orders` | طلباتي |
| `/orders/[id]` | تفاصيل الطلب، ومعاها Timeline متحرك للمراحل |
| `/account` | كشف الحساب، والملف الشخصي، والخروج من كل الأجهزة |

### Middleware

- لو حد مش مسجّل دخول فتح صفحة من صفحات العميل، يتحوّل لـ `/login?next=...`.
- الـ `next` لازم يكون مسار داخلي بس، عشان محدش يستخدمه يحوّل الناس لموقع تاني (open redirect).

## المعاينة الملوّنة: `<ModelPreview>`

**Props**:

```
{ baseImage, bodyMask, accessoryMask, comboImages, bodyColor, accessoryColor }
```

**الطبقات**:

```
<img base> + <div body-tint style="background:hex; mask-image:url(bodyMask); mix-blend-mode:multiply">
           + <div acc-tint  style="background:hex; mask-image:url(accMask);  mix-blend-mode:multiply">
```

**لما العميل يغيّر لون**:
- الطبقة بتعمل `transition: background-color 400ms ease-out`.
- ومعاها pulse خفيف على الصورة بـ Motion، `scale` من 1 لـ 1.015 ويرجع.
- لو فيه صورة حقيقية للتركيبة في `comboImages`، الموقع يعرضها بـ crossfade مدته 350ms.

**Reduced motion**: لو المستخدم مفعّل `prefers-reduced-motion: reduce`، اللون يتغيّر فوراً من غير pulse ولا crossfade (FR-053).

**Accessibility**: الصورة ليها `alt` بالشكل ده: `"{اسم الموديل} — جسم {لون} وكماليات {لون}"`.

## حالات الواجهة

كل صفحة بتعرض بيانات لازم يكون فيها الحالات دي:

- **loading**: skeleton بيلمع (shimmer)، وتقليل الحركة بيوقفه.
- **empty**: رسم توضيحي وزرار يوجّه العميل للخطوة الجاية.
- **error**: رسالة عامة وزرار "حاول تاني".
- **offline**: شريط "مش متصل" فوق الصفحة.

## الأنيميشن (FR-052)

| المكان | الأنيميشن |
|:--|:--|
| الانتقال بين الصفحات | View Transitions API، وMotion كبديل لو المتصفح مابيدعمهاش |
| الإضافة للسلة | صورة مصغّرة بتطير لأيقونة السلة، والعداد بينط |
| تحديث لحظي في المرحلة أو الرصيد | الرقم بيعد لحد القيمة الجديدة، والـ badge بيلمع مرة |
| الكروت | ظهور متتابع وهي داخلة الشاشة (stagger) |

## تنسيق رسالة الواتساب

ده من تطبيق المدير (FR-027). النسخة من غير أسعار بتشيل السطور اللي عليها 💰.

```
🧾 طلب رقم {orderNumber}
👤 {customerName} — {customerPhone}
📅 {date}  |  ⏱️ تسليم متوقع: {estimatedReadyDate}

{for each line}
▫️ {modelName} — {thicknessLabel}
   جسم: {bodyColor.name} | كماليات: {accessoryColor.name}
   الكمية: {quantity}
   💰 {unitPrice} × {quantity} = {lineTotal}
   📝 {note}
{end}

💰 الإجمالي: {total} ج.م
📝 ملاحظات: {customerNote}
```

الرسالة بتتعمل encode بـ `Uri.encodeComponent`، وبتتفتح على `https://wa.me/?text=...`.
