# إعداد الأمان للمشروع (خطوات يعملها صاحب المشروع)

المشروع شغال على **خطة Spark المجانية** في Firebase، ومعاها **Cloudflare** (مجاني برضه):

- **الموقع**: صفحات ثابتة على Cloudflare Pages.
- **توقيع رفع الصور**: Cloudflare Worker.
- **مافيش Cloud Functions**: كل عملية فيها فلوس (موافقة، دفعة، إلغاء) بتتعمل من تطبيق المدير في transaction واحدة، و `firestore.rules` بتتأكد من كل حقل وكل رابط بين المستندات.

الخطوات دي بتتعمل **مرة واحدة** من الـ consoles، لأنها محتاجة صلاحيات المالك. الكود جاهز يشتغل معاها.

> رتّبها كده: 1 ← 2 ← 3 ← 4 ← 5. علّم ✅ قدام كل خطوة تخلص.

---

## 1. خطة Spark: مافيش فاتورة

- **ماتحولش المشروع لـ Blaze.** على Spark مافيش كارت ولا فاتورة. لو الاستخدام عدّى الحد المجاني، العمليات بتترفض لحد اليوم اللي بعده، ومفيش فلوس بتتسحب.
- الحدود المهمة في اليوم: 50,000 قراءة، و 20,000 كتابة، و 20,000 مسح في Firestore.
- مصنع بالحجم ده بعيد عنها جداً: الموقع بيقرا الكتالوج كله بقراءة واحدة (`publicCatalog/current`)، والصفحات نفسها ثابتة.
- راقبها من Firebase Console ← **Firestore** ← **Usage**.

## 2. Authentication

1. Firebase Console ← **Authentication** ← **Sign-in method** ← فعّل **Email/Password** بس.
2. **التسجيل من الموقع لازم يفضل مفتوح**: Authentication ← Settings ← User actions ← سيب "Enable create (sign-up)" **مفعّل**.
   - مابقاش فيه سيرفر بيعمل الحسابات: الموقع بيعمل الحساب من المتصفح.
   - قبلها بيفحص كلمة المرور: 8 حروف على الأقل، ومش موجودة في قوائم التسريب (Have I Been Pwned، والكلمة نفسها مابتتبعتش).
   - الـ rules بتسمح بس بمستند عميل بالحقول المسموحة، من غير رصيد، و `verified: false`.
3. **Email enumeration protection**: Authentication ← Settings ← User actions ← فعّله. ده بيمنع أي حد يعرف إذا كان إيميل معين مسجّل ولا لأ.
4. **Password policy** (لو ظاهرة عندك في Authentication ← Settings): Require، و Minimum length 8.
5. **Authorized domains**: سيب بس اللي محتاجه، وامسح أي حاجة تانية:
   - `localhost`
   - دومين الموقع، و `<المشروع>.pages.dev`
   - دومين شاشة التصنيع (`length-factory-factory.web.app`)
6. **الحسابات الموقوفة**: مش محتاجة إعداد.
   - الـ rules بترفض أي كتابة من حساب `isActive: false`.
   - الموقع والتطبيق بيخرّجوه أول ما الإيقاف يتسجل.
   - "خروج من كل الأجهزة" بيكتب `signedOutAt`، وكل جهاز مفتوح بيخرج لوحده.
   - الجلسة بتخلص بعد 30 يوم من آخر تسجيل دخول.

> **اللي مش متاح على Spark**: الـ blocking functions وتسجيل محاولات الدخول الفاشلة في Cloud Logging. البديل:
> - Firebase Auth نفسه بيقفل محاولات الدخول الكتير من نفس المصدر لفترة.
> - App Check (الخطوة 3) بيمنع السكريبتات.
> - كل عملية حساسة بتتسجل في `securityEvents` (موافقة، دفعة، إيقاف، تغيير سعر).

## 3. App Check بـ reCAPTCHA Enterprise (مجاني لحد 10,000 تحقق في الشهر)

App Check بيضمن إن الطلبات جاية من الموقع والتطبيق بتوعنا بس، مش من سكريبت.

> App Check مابقاش بيقبل مفاتيح reCAPTCHA v3 الجديدة ("reCAPTCHA Classic has been deprecated"). البديل هو **reCAPTCHA Enterprise**، واسمه دلوقتي **Google Cloud Fraud Defense**. لو كنت عملت مفتاح v3 قبل كده، امسحه من [reCAPTCHA Admin](https://www.google.com/recaptcha/admin).

### مفتاح reCAPTCHA Enterprise (للموقع وشاشة التصنيع على الويب)

1. افتح [Google Cloud Console](https://console.cloud.google.com) واختار مشروع `length-factory` من فوق.
2. دوّر على **reCAPTCHA** (أو **Fraud Defense**) في خانة البحث. لو طلب **Enable API**، فعّله.
3. **Create key**:
   - **Display name**: `length-factory-web`.
   - **Application type / Platform**: **Web**.
   - **Domains**: دومين الموقع، و `<المشروع>.pages.dev`، و `length-factory-factory.web.app`، و `localhost`.
   - **Use checkbox challenge**: سيبه **مقفول** (المفتاح score-based، من غير مربع "أنا مش روبوت").
   - لو فيه اختيار **Web Application Firewall (WAF)**: سيبه مقفول.
4. هيديك **Key ID** واحد بس (مافيش secret). ده الـ **site key**، وعادي يكون علني:
   - في Cloudflare Pages كمتغير `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`.
   - وفي build شاشة التصنيع كـ `--dart-define=RECAPTCHA_SITE_KEY=...`.
5. Firebase Console ← **App Check** ← Apps ← تطبيق الويب ← **reCAPTCHA Enterprise** ← حط الـ Key ID ← Save.

### توكن للـ build بتاع الموقع (Cloudflare Pages)

الـ build بيقرا الكتالوج من Firestore عشان يعمل الصفحات الثابتة. بعد التفعيل، القراءة دي محتاجة توكن App Check، والـ build مافيهوش متصفح يجيب توكن.

1. Firebase Console ← App Check ← Apps ← **`length_factory (web)`** (الـ App ID بيخلص بـ `3fc432284e682cf81aa138`، مش تطبيق `windows`) ← ⋮ ← **Manage debug tokens** ← **Add debug token**.
   - سيبه يولّد التوكن، وسمّيه `cloudflare-pages-build`.
2. حطه في Cloudflare Pages ← المشروع ← **Settings** ← **Variables and Secrets**:
   - الاسم: `APP_CHECK_DEBUG_TOKEN`.
   - النوع: **Secret**، للـ Production بس.
3. التوكن ده بيقرا اللي الـ rules بتسمح بيه لأي زائر بس (الكتالوج وإعدادات التسليم). برضه غيّره كل 90 يوم.
4. وقت الـ build، `site/scripts/next-build.mjs` بيبدّل التوكن ده بتوكن قصير العمر قبل ما Next يبدأ. لو التوكن مش متسجّل على تطبيق الويب، الـ build بيقف برسالة `App Check debug token exchange failed: 403`.

### Android: Play Integrity

1. Firebase Console ← App Check ← تطبيق Android ← **Play Integrity**.
2. حط بصمة **SHA-256** لمفتاح التوقيع:
   - من Play Console ← Setup ← App signing.
   - أو للتجربة: `keytool -list -v -keystore <keystore>`.

### Windows (أجهزة المكتب والمصنع): Debug tokens

مافيش attestation رسمي لـ Windows، والـ SDK مابيولّدش التوكن لوحده، فبنعمل توكن لكل جهاز:

1. اعمل توكن جديد (UUID) على الجهاز نفسه:
   ```powershell
   [guid]::NewGuid().ToString()
   ```
2. سجّله في Firebase Console ← App Check ← Apps ← تطبيق Windows ← ⋮ ← **Manage debug tokens** ← Add، واكتب اسم الجهاز، زي "PC-مكتب-1".
3. احفظه في متغير بيئة على الجهاز ده بس، مش جوه التطبيق:
   ```powershell
   [Environment]::SetEnvironmentVariable('APP_CHECK_DEBUG_TOKEN', '<التوكن>', 'User')
   ```
   وبعدين اقفل التطبيق وافتحه تاني.
4. **غيّر التوكنات كل 90 يوم**، وامسح توكن أي جهاز يتشال أو يضيع فوراً من الـ console. التوكن اللي بيتمسح بيبطل يشتغل على طول.

### التفعيل (Enforcement)

استنى لحد ما الموقع والتطبيق يشتغلوا يومين، وتشوف في **App Check ← Metrics** إن تقريباً كل الطلبات verified. بعدها:

- فعّل **Enforce** على **Cloud Firestore**.
- فعّل **Enforce** على **Authentication** (لو ظاهر عندك).

بعد التفعيل، افتح الموقع واتأكد إن الكتالوج والسلة والطلبات شغالين، واعمل rebuild للموقع مرة (عشان تتأكد إن توكن الـ build شغال).

## 4. Cloudinary: الرفع بتوقيع بس، من الـ Worker

الإعداد القديم فيه upload preset اسمه `length_factory` من النوع unsigned. ده معناه إن **أي حد** يقدر يرفع صور على حسابك.

1. Cloudinary Console ← Settings ← **Upload** ← Upload presets ← امسح `length_factory`، أو خليه **Signed**.
2. Settings ← **API Keys**: هتحتاج الـ API Key والـ API Secret في الخطوة 5.

## 5. موقّع رفع الصور (Cloudflare Worker)

الـ Worker في `workers/upload-signature/`. بيشتغل كده:

1. بيتأكد من توكن Firebase بتاع اللي بيطلب، بمفاتيح Google.
2. بيقرا مستنده من Firestore بنفس التوكن، والـ rules هي اللي بتحكم. لازم يكون مدير شغّال.
3. بيوقّع فولدر واحد واسم عشوائي للصورة بس.

سر Cloudinary بيفضل في الـ Worker، ومابيوصلش للتطبيق خالص.

```powershell
cd workers/upload-signature
npx wrangler login
npx wrangler secret put CLOUDINARY_API_KEY
npx wrangler secret put CLOUDINARY_API_SECRET
npx wrangler deploy
```

- الأمر الأخير بيطبع عنوان الـ Worker، زي `https://lf-upload-signature.<حسابك>.workers.dev`.
- ابني تطبيق المدير بـ `--dart-define=UPLOAD_SIGNER_URL=<العنوان ده>` (شوف deploy.md).
- لو دومين شاشة التصنيع اتغير، عدّل `ALLOWED_ORIGINS` في `wrangler.toml` وارفع تاني.
- الـ Worker بيقبل توكنات Firebase حقيقية بس، فمش بيشتغل مع الـ emulator. اختباراته: `npm test -w workers/upload-signature`.

---

## مراجعة دورية

| كل | المهمة |
|:--|:--|
| أسبوع | راجع `securityEvents` من التطبيق: موافقات، ودفعات، وإيقاف حسابات، وتغيير أسعار |
| شهر | راجع Firestore Usage، و App Check Metrics، و Cloudflare ← Workers ← Metrics |
| 90 يوم | غيّر debug tokens بتاعة Windows وتوكن `APP_CHECK_DEBUG_TOKEN` بتاع الـ build |

---

## شاشة المصنع على الويب (T087)

شاشة التصنيع بتتبني من `lib/main_factory.dart` وبتترفع على Firebase Hosting (الـ target اسمه `factory`). Hosting متاح على Spark.

1. **اعمل site للمصنع** (مرة واحدة): Firebase Console ← **Hosting** ← **Add another site**، واختار اسم زي `length-factory-factory`.
2. **اربط الـ target بالـ site** (مرة واحدة، من فولدر المشروع):
   ```powershell
   firebase target:apply hosting factory length-factory-factory --project length-factory
   ```
3. **ضيف الدومين بتاعها** في Authorized domains وفي مفتاح reCAPTCHA (الخطوتين 2 و 3).
4. **ارفع**:
   ```powershell
   $env:RECAPTCHA_SITE_KEY = "<site key>"; npm run deploy:factory
   ```
   الأمر بيوقف لو المفتاح مش متحدد، لأن من غيره App Check هيرفض كل العمليات.

## بعد ما تخلّص الخطوات دي

- **النشر**: كمّل بـ [deploy.md](deploy.md).
- **الـ CSP**:
  - كل صفحة فيها CSP في `<meta>` بيسمح بس بالسكريبتات بتاعتها بالظبط (SHA-256 hashes)، ومعاها reCAPTCHA.
  - فيه كمان CSP عام في `site/public/_headers`.
  - ولو حد قدر يحقن سكريبت، `connect-src` بيمنعه يبعت بيانات لأي مكان غير Firebase و reCAPTCHA و Cloudinary.
