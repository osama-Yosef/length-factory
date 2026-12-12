# إعداد الأمان للمشروع (خطوات يعملها صاحب المشروع)

الخطوات دي بتتعمل **مرة واحدة** من الـ consoles، لأنها محتاجة صلاحيات المالك وفيها فلوس (خطة Blaze). الكود جاهز يشتغل معاها.

> رتّبها كده: 1 ← 2 ← 3 ← 4 ← 5. علّم ✅ قدام كل خطوة تخلص.

---

## 1. ترقية المشروع لخطة Blaze (T038)

Cloud Functions و App Hosting و Identity Platform محتاجين Blaze.

1. افتح [Firebase Console](https://console.firebase.google.com) ← مشروع `length-factory` ← ⚙️ ← **Usage and billing** ← **Modify plan** ← **Blaze**.
2. اربطه بحساب فوترة.
3. **مهم:** اعمل حد ميزانية عشان مايحصلش مفاجآت: Google Cloud Console ← **Billing** ← **Budgets & alerts** ← **Create budget**، مثلاً 10 دولار في الشهر، مع تنبيهات عند 50% و 90% و 100%.

الاستخدام المتوقع لمصنع بالحجم ده بيفضل غالباً في الحد المجاني.

## 2. تفعيل Identity Platform وإعداده (T038)

1. Firebase Console ← **Authentication** ← **Settings** ← **Upgrade to Identity Platform**.
2. **Password policy** (Authentication ← Settings ← Password policy):
   - Enforcement: **Require**.
   - Minimum length: **8**.
   - فعّل **Force upgrade on sign-in**.
3. **Email enumeration protection**: Authentication ← Settings ← User actions ← فعّل **Email enumeration protection**.
   ده بيمنع أي حد يعرف إذا كان إيميل معين مسجّل ولا لأ.
4. **منع التسجيل من العميل مباشرة**: Authentication ← Settings ← User actions ← **اقفل** "Enable create (sign-up)".
   التسجيل بيحصل بس عن طريق `registerCustomer` على السيرفر، اللي بيفحص كلمة المرور ويعمل rate limit.
5. **reCAPTCHA Enterprise**:
   - Google Cloud Console ← Security ← **reCAPTCHA Enterprise** ← Enable API.
   - بعدها Authentication ← Settings ← **reCAPTCHA** ← فعّله على Email/Password، والـ Enforcement mode **ENFORCE** لـ sign-in.
6. **Authorized domains**: سيب بس `localhost` ودومين الموقع ودومين شاشة التصنيع. امسح أي دومين مش مستخدم.
7. **منع الحسابات الموقوفة من الدخول (T106)**:
   - بعد نشر الـ Functions، روح Authentication ← Settings ← **Blocking functions**.
   - اتأكد إن `beforeUserSignedIn` مختارة لـ "Before sign in". النشر عادةً بيسجلها لوحده.
   - الـ function دي بترفض أي حساب موقوف، وبتسجل كل دخول ناجح (`login_success`).
   - **مهم**: لو الـ function وقعت، الدخول كله بيقف. راقب أخطاءها في Cloud Logging بعد النشر.
8. **تسجيل محاولات الدخول الفاشلة (T106)**:
   - Identity Platform ← Settings ← فعّل **Cloud Logging**.
   - اعمل topic في Pub/Sub اسمه `auth-failure-logs`.
   - Cloud Logging ← Log Router ← **Create sink**:
     - الوجهة: Pub/Sub topic `auth-failure-logs`.
     - الفلتر:
       ```text
       resource.type="identitytoolkit_project" AND jsonPayload.status.code>0 AND jsonPayload.methodName=~"SignIn"
       ```
   - بعدها `onAuthFailure` بتسجل كل محاولة فاشلة كحدث `login_failure`. الـ IP بيتحفظ مشفّر (hash) بس، والإيميل مبيتحفظش.

## 3. App Check (T039)

App Check بيضمن إن الطلبات جاية من الموقع والتطبيق بتوعنا بس، مش من سكريبت.

### الموقع وشاشة التصنيع على الويب: reCAPTCHA Enterprise

1. Google Cloud Console ← reCAPTCHA Enterprise ← **Create key**:
   - Type: **Website**.
   - Domains: دومين الموقع، ودومين شاشة التصنيع (`*.web.app`)، و `localhost` للتطوير.
2. انسخ الـ **Site key**، وحطه في App Hosting كمتغير `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY`، وفي build الـ Flutter web كـ `--dart-define=RECAPTCHA_SITE_KEY=...`.
3. Firebase Console ← **App Check** ← Apps ← تطبيق الويب ← **reCAPTCHA Enterprise** ← حط الـ site key.

### Android: Play Integrity

1. Firebase Console ← App Check ← تطبيق Android ← **Play Integrity**.
2. حط بصمة **SHA-256** لمفتاح التوقيع:
   - من Play Console ← Setup ← App signing.
   - أو للتجربة: `keytool -list -v -keystore <keystore>`.

### Windows (أجهزة المكتب والمصنع): Debug tokens

مافيش attestation رسمي لـ Windows، فبنستخدم debug token لكل جهاز:

على Windows الـ SDK **مابيولّدش** التوكن لوحده، فبنعمله إحنا لكل جهاز:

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

لما تتأكد إن الموقع والتطبيق شغالين، وفي **App Check ← Metrics** النسبة كلها verified:

- فعّل **Enforce** على Cloud Firestore.
- الـ Cloud Functions مفعّل عليها App Check من الكود نفسه (`enforceAppCheck: true`).

## 4. Cloudinary: إلغاء الرفع غير الموقّع (T040)

الإعداد الحالي فيه upload preset اسمه `length_factory` من النوع unsigned. ده معناه إن **أي حد** يقدر يرفع صور على حسابك.

1. Cloudinary Console ← Settings ← **Upload** ← Upload presets ← امسح `length_factory`، أو خليه **Signed**.
2. Settings ← **API Keys**: انسخ الـ API Key والـ API Secret.
3. حط السر في Secret Manager:
   ```powershell
   firebase functions:secrets:set CLOUDINARY_API_SECRET --project length-factory
   ```
4. الـ API Key الـ CLI هيطلبه أول deploy (`CLOUDINARY_API_KEY`).
5. من دلوقتي الرفع بيحصل بتوقيع من `getUploadSignature`، اللي للمدير بس.

## 5. الأسرار ونشر الـ Functions

اتبع `functions/src/scripts/setup-secrets.md`، وبعدين:

- **تحديث الموقع لما الأسعار تتغير (T098)**: الـ trigger `onModelWrite` بيكلّم الموقع على `/api/revalidate`.
  - حط نفس قيمة `REVALIDATE_SECRET` في الـ Functions:
    ```powershell
    firebase functions:secrets:set REVALIDATE_SECRET --project length-factory
    ```
    وفي متغيرات App Hosting بتاعة الموقع.
  - اعمل ملف `functions/.env.length-factory` فيه `SITE_URL=https://<رابط الموقع>`.
  - من غيرهم الموقع بيتحدّث لوحده كل ساعة بس.

```powershell
firebase deploy --only firestore:rules,firestore:indexes,functions --project length-factory
```

> **قبل نشر القواعد الجديدة**: شغّل ترحيل البيانات (`migrate-v2`)، الأول بـ `--dry-run` وراجع التقرير. القواعد الجديدة بتمنع التطبيق القديم من كتابة الرصيد والطلبات مباشرة.

---

## مراجعة دورية

| كل | المهمة |
|:--|:--|
| أسبوع | راجع `securityEvents` من التطبيق: محاولات دخول فاشلة كتير، أو `rate_limited`، أو `app_check_failed` |
| شهر | راجع Billing و App Check Metrics |
| 90 يوم | غيّر debug tokens بتاعة Windows، و `REVALIDATE_SECRET` |

---

## شاشة المصنع على الويب (T087)

شاشة التصنيع بتتبني من `lib/main_factory.dart` وبتترفع على Firebase Hosting (الـ target اسمه `factory`). موقع العملاء (Next.js) بقى في فولدر `site/`، لأن Flutter بيستخدم فولدر `web/` لنسخة الويب.

1. **اعمل site للمصنع** (مرة واحدة): Firebase Console ← **Hosting** ← **Add another site**، واختار اسم زي `length-factory-factory`.
2. **اربط الـ target بالـ site** (مرة واحدة، من فولدر المشروع):
   ```powershell
   firebase target:apply hosting factory length-factory-factory --project length-factory
   ```
3. **ضيف الدومين بتاع الـ site** (`length-factory-factory.web.app`) في **Authentication ← Settings ← Authorized domains**، وفي الدومينات المسموحة لمفتاح reCAPTCHA Enterprise.
4. **ارفع**:
   ```powershell
   $env:RECAPTCHA_SITE_KEY = "<site key>"; npm run deploy:factory
   ```
   الأمر بيوقف لو المفتاح مش متحدد، لأن من غيره App Check هيرفض كل العمليات.

## App Hosting بعد نقل الموقع لـ `site/`

لو الـ backend بتاع App Hosting اتعمل قبل كده على فولدر `web`، غيّر الـ **Root directory** لـ `site`: Firebase Console ← **App Hosting** ← الـ backend ← **Settings** ← **Deployment**.


## بعد ما تخلّص الخطوات دي (T128)

- **النشر**: كمّل بـ [deploy.md](deploy.md): النسخة الاحتياطية، والترحيل، وترتيب رفع الـ indexes والـ functions والـ rules، والموقع، والدومين.
- **تطبيق المدير**: العميل اللي بيسجّل دخول في التطبيق بيشوف شاشة "اطلب من الموقع" بس. ابني التطبيق بـ `--dart-define=SITE_URL=https://<الدومين>`، ومن غيره الشاشة بتظهر من غير زرار الموقع.
- **الفحص بعد النشر**: الـ headers على securityheaders.com (المطلوب A+)، و PageSpeed Insights على الموبايل. الخطوات في deploy.md، جزء 8.
- **الـ CSP**: الصفحات الثابتة (الرئيسية والموديلات والعروض) فيها `'unsafe-inline'` للسكريبتات، لأن Next محتاجها في الصفحات المتخزنة. صفحات الحساب والسلة والطلبات بتستخدم nonce و `strict-dynamic`. ولو حد حقن سكريبت، `connect-src` بيمنعه يبعت أي بيانات لأي مكان غير Firebase.
