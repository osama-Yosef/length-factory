# Research: موقع العملاء وتطوير تطبيق الإدارة وشاشة التصنيع

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-10

القرارات الأربعة الأولى اختارها صاحب المشروع (2026-12-10). الباقي قرارات تقنية بتكمّلها.

---

## R1. تقنية موقع العملاء

- **Decision**: Next.js (App Router) و React و TypeScript، ومعاهم Tailwind CSS v4 ومكتبة Motion للأنيميشن. هنستخدم آخر إصدار مستقر وقت التنفيذ (Next.js 16.x و React 19.x و Motion 12.x).
- **Rationale**:
  - صفحات الكتالوج بتترندر على السيرفر (SSR و ISR)، فبتفتح بسرعة (SC-003) وجوجل بيقدر يقراها.
  - Motion بيدّي انتقالات بين الصفحات وأنيميشن للعناصر المشتركة وللسلة، وبيحترم إعداد "تقليل الحركة" بسهولة (FR-052, FR-053).
  - Tailwind v4 بيدعم RTL من غير إعدادات زيادة، عن طريق الخصائص المنطقية زي `ms-*` و `me-*`.
- **Alternatives considered**:
  - **Flutter Web**: أول تحميل تقيل، وجوجل مش بيقرا الصفحات كويس، وإحساسه مش إحساس موقع حقيقي.
  - **Astro + React**: الأجزاء التفاعلية الكتير (السلة، المعاينة، التحديثات اللحظية) هتخليه أعقد.

## R2. الـ Backend والعمليات الحساسة

- **Decision**: نفس مشروع Firebase اللي اسمه `length-factory` (قاعدة Firestore في منطقة `eur3`). العمليات الحساسة تتنفذ في **Cloud Functions (2nd gen, Node.js 22, TypeScript)** في منطقة `europe-west1`.
- **Rationale**: القواعد لوحدها مش كفاية لثلاث حاجات:
  1. **حساب السعر على السيرفر (FR-016)**: القواعد مابتقدرش تحسب سعر من تخانة وألوان وعروض.
  2. **إخفاء الأسعار عن العامل (FR-037)**: Firestore مابيقدرش يخفي حقول معينة جوه المستند. فالحل مجموعة منفصلة اسمها `productionOrders` من غير أسعار، والـ Functions بس هي اللي بتكتب فيها.
  3. **سجل حساب ماينفعش يتعدّل وسجل أمان (FR-023, FR-049)**: لازم يتكتبوا من السيرفر.
- **الثغرات الحالية اللي هتتقفل**:
  - في `firestore.rules`، العميل يقدر يكتب `balance` بنفسه (بشرط إنه يزيد بس)، ويقدر يقلل `quantity` المنتج.
  - العامل يقدر يقرأ `orders` كاملة بالأسعار.
  - رفع الصور على Cloudinary بيتم بـ preset غير موقّع (unsigned)، يعني أي حد يقدر يرفع صور.
- **Cost**: محتاج باقة **Blaze**. التكلفة المتوقعة للحجم ده (مئات العملاء وعشرات الطلبات في اليوم) جوه الحصة المجانية أو بقروش.
- **Alternatives considered**:
  - **القواعد بس**: مابتحققش FR-016 و FR-037 و FR-049.
  - **Supabase**: محتاج ننقل كل البيانات ونعيد كتابة طبقة البيانات في التطبيق كله.

## R3. شاشة التصنيع على الثلاث منصات

- **Decision**: Flutter واحد للثلاث منصات. نطوّر `WorkerShell` الموجود، ونعمل له مدخل خاص `lib/main_factory.dart` بيشغّل شاشة التصنيع بس.
  - **الويب**: نفس المدخل يتبني Flutter Web على موقع Firebase Hosting منفصل (`factory`)، على دومين فرعي زي `factory.<domain>`.
  - **أندرويد وويندوز**: التطبيق الحالي، والعامل بيدخل على `WorkerShell` زي ما هو دلوقتي.
- **Rationale**: الشاشة داخلية، فالـ SEO مش مهم ليها، وكود واحد بيضمن إن السلوك واحد على الثلاث منصات (FR-035). كمان Firebase بالفعل متظبط للويب في `firebase_options.dart`.
- **Alternatives considered**: صفحة جوه موقع Next.js، وده معناه إن نفس الشاشة تتكتب مرتين ونحافظ على نسختين.

## R4. تلوين صورة الموديل

- **Decision**: صورة واحدة ومعاها ماسكين.
  - المدير يرفع لكل موديل ثلاث صور: **صورة أساسية** للموديل بلون فاتح أو رمادي محايد، و**ماسك للجسم**، و**ماسك للكماليات**. الماسك صورة PNG بنفس المقاس، أبيض في الجزء اللي هيتلوّن وشفاف في الباقي.
  - الموقع بيعرض الصورة الأساسية، وفوقها طبقتين. كل طبقة لونها `background-color` بلون الجزء، ومحددة بـ CSS `mask-image` على الماسك بتاعها، ومعمولة بـ `mix-blend-mode: multiply`. كده الإضاءة والظلال الحقيقية بتفضل باينة.
  - تغيير اللون عبارة عن `transition` على `background-color` بيتنفذ على الـ GPU في حوالي 400ms (FR-008, SC-002)، ومعاه pulse خفيف بـ Motion.
  - لو فيه صورة حقيقية للتركيبة في `comboImages`، الموقع يعرضها بـ crossfade بدل التلوين (حسب Clarification Q2).
- **Rationale**: شكل واقعي، ومن غير صور لكل تركيبة، ومن غير canvas أو تقطيع الصورة على السيرفر. كمان شغّال في كل المتصفحات الحديثة.
- **Fallback**: لو المتصفح مابيدعمش `mask-image`، يظهر مربع لون صغير جنب الصورة الأساسية.
- **Alternatives considered**: رسم SVG لكل موديل، وده محتاج مصمم والشكل بيبقى رسم مش صورة حقيقية.

---

## R5. استضافة الموقع

- **Decision**:
  - **الموقع**: **Firebase App Hosting** في منطقة `europe-west4` لنفس المشروع، وبيتنشر تلقائي من فرع `main` على GitHub.
  - **شاشة التصنيع**: **Firebase Hosting** على موقع منفصل.
  - **الأسرار**: في **Secret Manager**.
- **Rationale**: بيدعم Next.js كامل (SSR و ISR و Server Actions)، والموقع جوه نفس المشروع ونفس صلاحيات IAM، والأسرار مش بتبقى جوه الكود (FR-050).
- **Alternatives**: Vercel. ممتاز، بس هيبقى عندنا مزوّد تاني وأسرار في مكانين.

## R6. الحساب والجلسة وكلمة المرور

- **Decision**:
  - **تفعيل Identity Platform**: نرقّي Firebase Auth لـ Google Cloud Identity Platform، والحصة المجانية 50k مستخدم نشط في الشهر. ده بيدّينا:
    - Password Policy (8 حروف على الأقل) لـ FR-002.
    - Email Enumeration Protection لـ FR-005.
    - reCAPTCHA Enterprise للدخول والتسجيل لـ FR-046.
    - إمكانية نقفل التسجيل من جهاز العميل مباشرة.
  - **التسجيل**: بيتم عن طريق callable اسمه `registerCustomer` بيعمل الآتي:
    - يفحص كلمة المرور على Have I Been Pwned بطريقة k-anonymity، يعني أول 5 حروف بس من SHA-1 هي اللي بتخرج (FR-002).
    - يعمل الحساب بالـ Admin SDK، ويعمل `users/{uid}` بـ `role=customer` و `verified=false`.
    - يحدد عدد المحاولات لكل IP ولكل جهاز.
  - **الجلسة**: Firebase Auth بتخزين `browserLocalPersistence`، فالـ refresh token بيفضل محفوظ. وفيه حد خمول 30 يوم (FR-003):
    - الموقع بيحدّث `sessions/{uid}.lastSeenAt` مرة واحدة في اليوم بالكتير.
    - لو العميل فتح الموقع وآخر نشاط أقدم من 30 يوم، الموقع يعمل `signOut`.
    - فيه job مجدولة كل يوم بتعمل `revokeRefreshTokens` للحسابات اللي فاتت عليها 30 يوم.
  - **الخروج من كل الأجهزة (FR-004)**: callable اسمه `signOutEverywhere` بيعمل `revokeRefreshTokens`.
  - **الإيقاف (FR-031)**: callable اسمه `setCustomerActive` بيعمل revoke، وبيعطّل الحساب في Auth.
- **Rationale**: Firebase session cookies أقصاها 14 يوم، فمش بتحقق الـ 30 يوم من غير تعقيد. الـ refresh token مع حد الخمول أبسط وبيحقق المطلوب.
- **Password storage (FR-042)**: Firebase/Identity Platform بيخزن كلمات المرور بـ scrypt معدّل، ومحدش يقدر يقراها، ولا حتى المدير.

## R7. حماية الـ Functions والموقع

- **App Check**:
  - reCAPTCHA Enterprise للويب، و Play Integrity لأندرويد.
  - كل الـ callables شغالة بـ `enforceAppCheck: true`.
  - ويندوز مالوش provider رسمي، فهنستخدم debug tokens مسجّلة لأجهزة المصنع بس، وتطبيق ويندوز مخصص للمدير والعامل.
- **Rate limiting**: عداد في `rateLimits/{key}` بنافذة زمنية ثابتة. المجموعة دي مقفولة على الـ clients، والـ Functions بس هي اللي بتكتب فيها. بيتطبق على التسجيل والطلب والمراحل وأي استدعاء بيكلّف.
- **Validation**:
  - كل مدخل بيتفحص بـ **Zod** في الموقع وفي الـ Functions بنفس الـ schemas من الحزمة المشتركة `packages/shared`.
  - النصوص الحرة زي الملاحظات والأسماء بتتقصّ لطول أقصى وبتتشال منها أحرف التحكم.
  - React بيعمل escape تلقائي للنصوص، وممنوع `dangerouslySetInnerHTML` (FR-047).
- **HTTP security headers**: بتتظبط في `next.config` و `middleware`:
  - CSP بـ nonce لكل request، و `frame-ancestors 'none'`.
  - HSTS (سنتين و preload)، و `X-Content-Type-Options`، و `Referrer-Policy: strict-origin-when-cross-origin`.
  - `Permissions-Policy` اللي بتقفل الكاميرا والميكروفون والموقع الجغرافي (FR-043).
- **Errors (FR-048)**: الـ Functions بترجع `HttpsError` برسالة عربية عامة وكود ثابت، والتفاصيل بتروح Cloud Logging بس.
- **Security events (FR-049)**: الـ Functions بتكتب في `securityEvents`، وكمان بتسجل أحداث الدخول (`beforeUserSignedIn` blocking function) لما Identity Platform يتفعّل.
- **Dependencies**:
  - `npm audit` و Dependabot على `site/` و `functions/`.
  - `/security-review` قبل كل إطلاق (SC-006).

## R8. الصور

- **Decision**: نكمّل على Cloudinary لأنه موجود ومتظبط (cloud name `dytgdp642`)، بس الرفع يبقى **موقّع**:
  - callable اسمه `getUploadSignature`، للمدير بس، بيرجع توقيع لمجلد ونوع محدد.
  - الـ unsigned preset الحالي يتشال.
  - الموقع بيعرض الصور بـ `f_auto,q_auto,w_*` عن طريق loader مخصص لـ `next/image`.
- **Rationale**: بيقفل الثغرة الحالية، وبيدّي تحويلات وضغط تلقائي للصور.

## R9. الوقت الحقيقي والتحديثات اللحظية

- **Decision**: الموقع وشاشة التصنيع والتطبيق بيسمعوا لـ Firestore بـ `onSnapshot`. كده التحديث بيوصل في أقل من 5 ثواني (FR-024, FR-041, SC-004).
- **Website**:
  - الصفحات العامة، زي الكتالوج وصفحة الموديل والعروض، بتترندر على السيرفر بـ ISR ومعاها `revalidateTag`. الـ tag بيتنادى من Function لما المدير يعدّل موديل.
  - صفحات الحساب، زي الطلبات وكشف الحساب والسلة، Client Components بتسمع لـ Firestore مباشرة.

## R10. مدة التسليم المتوقعة

- **Decision**:
  - **العداد**: `stats/production.openOrders` بيتحدّث من الـ Functions لما طلب يدخل التصنيع، أو يتعلّم جاهز، أو يتلغى.
  - **المعادلة**:
    - `days = min(8, 3 + floor(openOrders / ordersPerExtraDay))`
    - `ordersPerExtraDay` افتراضياً 5، وقيمته في `settings/delivery`.
  - **التاريخ**: بأيام الشغل بتوقيت `Africa/Cairo`، والجمعة إجازة.
  - **العرض للعميل**: الموقع بيقرا `publicConfig/delivery.estimatedDays` بس، من غير عدد الطلبات، والقيمة دي بتتحسب من trigger.
  - **ساعة الطلب**: التقدير بيتحسب تاني ويتحفظ في الطلب. ولو `openOrders` فات طاقة 8 أيام، يتكتب `stats/production.overCapacity=true` والمدير يشوف تنبيه.

## R11. الواتساب والطباعة في تطبيق المدير

- **WhatsApp**: نضيف حزمة `url_launcher`، ونفتح `https://wa.me/?text=<encoded>` من غير رقم، فالمدير يختار يبعت لمين (حسب الافتراض في الـ spec). فيه قالبين للرسالة: بالأسعار ومن غيرها.
- **Print**: نوسّع `InvoicePdfService` الموجود بقالب تاني اسمه "أمر شغل" من غير أسعار، ونفضل على `pdf` و `printing`.

## R12. تنظيم المشروع (Monorepo)

- **Decision**: ريبو واحد، وفيه npm workspaces لـ `site/` و `functions/` و `packages/shared/`. تطبيق Flutter يفضل في جذر الريبو زي ما هو.
- `packages/shared` فيه منطق TypeScript بحت من غير Firebase:
  - حساب السعر، وتطبيق العروض، ومعادلة التسليم.
  - Zod schemas.
- الحزمة دي بيستخدمها الموقع (عشان يعرض السعر فوراً) والـ Functions (عشان تعتمد السعر النهائي). كده الحساب بيطلع واحد في الاتنين.
- المنطق ده ليه نسخة Dart في التطبيق (`lib/features/catalog/domain`) للعرض بس، ومعاها test مشترك بنفس حالات الاختبار في `packages/shared/test/fixtures/pricing-cases.json`.

## R13. الاختبارات

| الطبقة | الأداة |
|:--|:--|
| منطق مشترك (سعر، عروض، تسليم) | Vitest |
| Cloud Functions | Vitest + Firebase Emulator Suite (Auth, Firestore, Functions) |
| قواعد Firestore | `@firebase/rules-unit-testing` على الـ emulator. كل صف في جدول الصلاحيات ليه test |
| الموقع | Vitest + Testing Library، و Playwright للـ e2e (تسجيل → طلب → ظهور في التصنيع) |
| Flutter | `flutter_test` و `bloc_test` و `mocktail` و `fake_cloud_firestore` (الموجودين) |
| الأداء | Lighthouse CI (LCP < 2.5s على Moto G Power / Slow 4G) |
| الأمان | `/security-review`، و `npm audit`، وفحص الـ headers بـ securityheaders.com |

## R14. ترحيل البيانات الحالية

- **Products**: المنتجات القديمة في `products` تفضل للقراءة بس عشان الطلبات القديمة، ومابتظهرش في الموقع. الكتالوج الجديد في `models`.
- **Orders**: الطلبات القديمة تتحوّل بسكريبت لمرة واحدة (`functions/src/scripts/migrate-v2.ts`):

  | الحالة القديمة | الحالة الجديدة |
  |:--|:--|
  | `pending` و `preparing` | `in_production` |
  | `completed` | `delivered` |
  | `cancelled` | `cancelled` |

  والسكريبت بيعمل `productionOrders` للطلبات النشطة.
- **Payments**: `payments` تتنقل لـ `ledger` كحركات `payment`، وطلبات العميل القديمة تتسجل `order_charge`. والسكريبت بيتأكد إن مجموع الحركات = `users.balance` الحالي، ولو فيه فرق يسجّل تقرير ومابيصلحش لوحده.
- **Customers**: كل العملاء الحاليين يتعلّموا `verified=true`، لأنهم عملاء معروفين.

## R15. التشغيل من غير سيرفر (Spark) — 2026-12-12

- **Decision**: نشيل الـ Cloud Functions. العميل والعامل بيكتبوا مباشرة، والـ Firestore rules بتتحقق، والمدير هو اللي بيكتب الفلوس. الكتابات المترابطة بتتعمل في batched write واحدة، والـ rules بتستخدم `getAfter()` و `existsAfter()` عشان تتأكد إن الطلب والحركة والرصيد والحدث اتكتبوا مع بعض.
- **Rationale**: Spark مابيسمحش بالـ Functions. الـ rules بتتنفذ على سيرفر Google، فالعميل مايقدرش يتخطاها، ومجانية.
- **Alternatives considered**:
  - Cloudflare Workers بـ Firestore REST مكان الـ Functions: محتاج service account على Cloudflare، وشغل أكتر بكتير.
  - Supabase: إعادة بناء كاملة للداتا والتطبيق.

## R16. استضافة الموقع الثابت

- **Decision**: **Cloudflare Pages**، و Next.js `output: 'export'`. صفحة الموديل `/models/[slug]` بتتبني لكل موديل موجود وقت البناء، والموديل الجديد بيفتح من صفحة واحدة بتقرا الـ slug من الرابط (`_redirects`). الـ headers من `public/_headers`، والـ CSP بـ hashes بتتحسب بعد البناء (`scripts/csp-hashes.mjs`).
- **Rationale**: باندويدث مفتوحة ودومين ببلاش، ونفس الحساب هيشغّل الـ Worker.
- **Alternatives considered**: Firebase Hosting على Spark، وحده حوالي 360MB في اليوم.

## R17. توقيع رفع الصور

- **Decision**: Cloudflare Worker بياخد Firebase ID token. بيتحقق من التوقيع بمفاتيح Google العامة (`jose`)، وبعدين بيقرا `users/{uid}` من Firestore REST بنفس التوكن، ولازم الدور يكون `admin`. بعد كده بيوقّع لفولدر واحد و `public_id` عشوائي. سر Cloudinary بيتخزن بـ `wrangler secret`.
- **Alternatives considered**: الرفع اليدوي من موقع Cloudinary.

## R18. حساب السعر في تطبيق المدير

- **Decision**: نفس قواعد `packages/shared/src/pricing.ts` بالظبط في Dart، وملف حالات مشترك `fixtures/pricing-cases.json` بيشتغل عليه Vitest و `flutter test`. الموقع بيعرض السعر بنسخة TypeScript، والمدير بيحسب النهائي بنسخة Dart، والاختبار المشترك بيضمن إنهم يطلعوا نفس الرقم.
