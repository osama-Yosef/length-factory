# Quickstart: التشغيل المحلي والتحقق من الميزة

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

الدليل ده بيشغّل كل حاجة محلياً على Firebase Emulators، وبيتأكد إن الميزة شغالة من أولها لآخرها. تفاصيل البيانات في [data-model.md](./data-model.md)، وتفاصيل الواجهات في [contracts/](./contracts/).

## المتطلبات

- Node.js 22 و npm 10.
- Flutter 3.24 أو أحدث (موجود بالفعل).
- Firebase CLI 14 أو أحدث: `npm i -g firebase-tools`.
- Java 21، لأن Firestore Emulator محتاجه.

## التشغيل

```powershell
# 1) الحزم (من جذر الريبو)
npm install

# 2) الـ Emulators: Auth + Firestore بس (خطة Spark: مافيش Cloud Functions)
npm run emulators

# 3) في terminal تاني: البيانات التجريبية
npm run seed
#    مدير، عامل، عميل موثّق، عميل غير موثّق، موديل "طوله ساقط"
#    (تخانات 1 و 1.5 و 2 مم، ألوان منها لون مميز)، عرض، باكدج،
#    و publicConfig/delivery و publicCatalog/current (الكتالوج اللي الموقع بيقراه)

# 4) الموقع على http://localhost:3000 (dev)، أو النسخة الثابتة زي الإنتاج:
npm run dev -w site
#    $env:NEXT_PUBLIC_USE_EMULATORS="true"; npm run build -w site; npx serve site/out -l 3001

# 5) شاشة التصنيع على الويب، على http://localhost:5050
flutter run -d chrome -t lib/main_factory.dart --web-port 5050 --dart-define=USE_EMULATORS=true

# 6) تطبيق المدير على ويندوز أو أندرويد (وهو مفتوح بيوافق لوحده على طلبات العملاء الموثّقين)
flutter run -d windows --dart-define=USE_EMULATORS=true

# رفع الصور محتاج موقّع الـ Worker (workers/upload-signature). الـ Worker بيقبل توكنات
# Firebase حقيقية بس، فمش بيشتغل مع الـ emulator. اختباراته: npm test -w workers/upload-signature
```

بيانات الدخول التجريبية موجودة في `emulator-seed/accounts.json`. كلها حسابات وهمية للـ emulator بس.

## الاختبارات الآلية

```powershell
npm test -w packages/shared                 # السعر والعروض ومعادلة التسليم
npm test -w site                            # الموقع (Vitest) وسكريبت الـ CSP
npm test -w workers/upload-signature        # موقّع رفع الصور
npm run test:rules -w tools                 # firestore.rules: كل صف في contracts/firestore-access.md + عمليات Spark
npm run test:scripts -w tools               # الترحيل والـ seed
npm run test:e2e -w site                    # Playwright على الـ emulators: السيناريوهات تحت
flutter test                                # التطبيق، ومعاه pricing-cases المشتركة
```

**النتيجة المطلوبة**: كله أخضر، ومافيش test متخطّى.

## سيناريوهات التحقق اليدوي

| # | الخطوات | النتيجة المتوقعة | المرجع |
|:-:|:--|:--|:--|
| 1 | سجّل حساب جديد بكلمة مرور `password123` | ترفض، وتظهر رسالة "كلمة مرور ضعيفة أو مسرّبة" | FR-002 |
| 2 | سجّل بكلمة مرور قوية، وبعدين اقفل المتصفح وافتحه تاني | لسه داخل | FR-003 |
| 3 | افتح "طوله ساقط"، واختار لون جسم أحمر | الجسم بس هو اللي يتلوّن بأنيميشن في أقل من ثانية، والكماليات تفضل زي ما هي | FR-008 |
| 4 | اختار تخانة 2 مم ولون كماليات مميز | السعر = سعر 2 مم + 15، والتفصيل ظاهر | FR-009 |
| 5 | ضيف نفس الموديل مرتين بلونين مختلفين | يظهروا سطرين | Acc. 1.7 |
| 6 | ابعت الطلب كعميل غير موثّق | "طلبك وصل للمصنع" بإجمالي تقديري، والحالة "بانتظار موافقة المصنع"، ومايظهرش في شاشة التصنيع، والرصيد ماتغيّرش | FR-006 |
| 7 | من التطبيق، وافق على الطلب كمدير | خلال 5 ثواني: رقم `LF-…` والسعر النهائي، والطلب في شاشة التصنيع، ورصيد العميل يزيد، والعميل يبقى موثّق. طلبات العميل الموثّق بتتوافق لوحدها والتطبيق مفتوح | FR-006, FR-020 |
| 8 | افتح شاشة التصنيع كعامل، وافتح DevTools → Network | مافيش أي حقل سعر في أي response | FR-037 |
| 9 | دوس "تم اللحام" قبل "تم التقطيع" | الزرار مقفول، ولو اتبعت الكتابة مباشرة الـ rules ترفضها (`permission-denied`) | FR-038 |
| 10 | دوس "تم التقطيع"، وبعدين "تراجع" خلال 5 دقايق | المرحلة ترجع زي ما كانت | FR-039 |
| 11 | كمّل للحام والرش | الطلب يبقى "جاهز للتسليم" ويختفي من شاشة التصنيع (النسخة بتفضل لحد التسليم عشان التراجع)، والعميل يشوف التحديث | FR-040, FR-041 |
| 12 | من التطبيق، سجّل دفعة 100 ج للعميل | كشف حساب العميل يتحدّث خلال 5 ثواني من غير reload | FR-024 |
| 13 | من console المتصفح، كعميل: `updateDoc(users/uid, {balanceCents: 0})` | يترفض `permission-denied` | FR-045 |
| 14 | من التطبيق، دوس "واتساب" على طلب، واختار النسخة من غير أسعار | يتفتح واتساب برسالة مطابقة للقالب، ومن غير سطور الـ 💰 | FR-027 |
| 15 | اعمل عرض ينتهي بعد دقيقة | يظهر في `/offers`، ويختفي بعد ما ينتهي، والسلة تنبّه العميل | FR-033 |
| 16 | فعّل "تقليل الحركة" في نظام التشغيل | الأنيميشن يتوقف، والألوان تتغيّر فوراً | FR-053 |

## فحص الأداء والأمان قبل الإطلاق

```powershell
npm run lighthouse -w site    # LCP < 2.5s، و Performance ≥ 90، و Accessibility ≥ 95
npm audit --omit=dev         # مافيش ثغرات high أو critical
```

- شغّل `/security-review` على الفرق كله، والمطلوب صفر مشاكل مؤكدة (SC-006).
- افحص الـ headers على `https://securityheaders.com` بعد النشر على Cloudflare Pages، والمطلوب درجة A+ (الـ headers في `site/public/_headers`، وكل صفحة فيها CSP بالـ hashes في `<meta>`).
