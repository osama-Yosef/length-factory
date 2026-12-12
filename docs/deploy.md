# النشر على الإنتاج (خطوات يعملها صاحب المشروع)

الخطوات دي بتشتغل على مشروع Firebase الحقيقي `length-factory`، فبتتعمل من جهازك وبحسابك، وبالترتيب ده. قبل ما تبدأ لازم تكون خلّصت [security-setup.md](security-setup.md): خطة Blaze، و Identity Platform، و App Check، و Cloudinary، والأسرار.

| المهمة | الخطوة |
|:--|:--|
| T126 | 1 لـ 4: نسخة احتياطية، الترحيل، ورفع الـ indexes والـ functions والـ rules |
| T127 | 5 لـ 7: الموقع على App Hosting، والدومين، وشاشة المصنع، وتطبيق المدير |
| T125 / T124 | 8: فحص الـ headers والأداء بعد النشر |

## 0. التجهيز (مرة واحدة)

```powershell
firebase login
gcloud auth login
gcloud auth application-default login   # سكريبت الترحيل بيستخدم الصلاحيات دي
gcloud config set project length-factory
npm install
npm run build:shared
```

اتأكد إن كل الاختبارات خضرا قبل النشر (شوف `README.md`، جزء Tests).

## 1. نسخة احتياطية من Firestore

```powershell
gcloud firestore export gs://length-factory.appspot.com/backups/before-v2-$(Get-Date -Format yyyyMMdd-HHmm)
```

لو حصلت مشكلة، الرجوع بيكون بـ `gcloud firestore import` لنفس المسار.

## 2. الترحيل: تجربة الأول (dry run)

```powershell
npm run migrate-v2 -w functions -- --project length-factory --dry-run
```

- السكريبت بيكتب `migration-report.json` في الفولدر اللي انت فيه. الملف ده فيه بيانات العملاء، فماتشاركوش ومايترفعش (الـ git بيتجاهله).
- **راجع التقرير بنفسك**: عدد العملاء والطلبات والمدفوعات، وأي عميل رصيده مش مطابق لتاريخه (`mismatches`).

## 3. الترحيل الحقيقي

بعد ما توافق على التقرير:

```powershell
# لو مفيش mismatches
npm run migrate-v2 -w functions -- --project length-factory

# لو فيه mismatches ووافقت تتسجل كتسويات في الكشف
npm run migrate-v2 -w functions -- --project length-factory --reconcile
```

السكريبت بيرفض يكمل من غير `--reconcile` لو فيه أي رصيد مش مطابق.

## 4. رفع الـ indexes ثم الـ functions ثم الـ rules

الترتيب ده مهم. الـ indexes بتاخد وقت عشان تتبني، والـ functions لازم تكون شغالة قبل ما الـ rules الجديدة تمنع الكتابة المباشرة من الأجهزة.

```powershell
firebase deploy --only firestore:indexes --project length-factory
# استنى لحد ما كل الـ indexes تبقى "Enabled" في Console ← Firestore ← Indexes

# قيم الـ functions (مرة واحدة): عنوان الموقع اللي بيتعمله revalidate
#   functions/.env.length-factory  →  SITE_URL=https://<الدومين>
firebase deploy --only functions --project length-factory

firebase deploy --only firestore:rules --project length-factory
```

لو `REVALIDATE_SECRET` أو `CLOUDINARY_API_SECRET` مش متسجلين، `firebase deploy` هيطلب منك تكتبهم (Secret Manager). لازم تكون نفس القيمة في الـ functions وفي App Hosting.

## 5. الموقع على Firebase App Hosting

1. **أول مرة بس**: اعمل الـ backend واربطه بالـ GitHub repo، وخلّي الفرع `main` والـ Root directory `site`:
   ```powershell
   firebase apphosting:backends:create --project length-factory --location europe-west4
   firebase apphosting:secrets:set REVALIDATE_SECRET --project length-factory
   firebase apphosting:secrets:set CLOUDINARY_API_SECRET --project length-factory
   ```
2. في Console ← **App Hosting** ← الـ backend ← **Environment**، حط `NEXT_PUBLIC_FIREBASE_API_KEY` و `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` (باقي القيم في `site/apphosting.yaml`).
3. بعد كده، أي push على `main` بيعمل rollout لوحده. ممكن تعمل rollout يدوي من الـ Console.

## 6. الدومين

1. Console ← **App Hosting** ← الـ backend ← **Settings** ← **Custom domains** ← ضيف الدومين، واعمل سجلات الـ DNS اللي بيطلبها، واستنى الشهادة.
2. ضيف الدومين في:
   - **Authentication ← Settings ← Authorized domains**
   - الدومينات المسموحة لمفتاح **reCAPTCHA Enterprise** بتاع App Check
3. حدّث `SITE_URL` في الـ functions بالدومين الجديد، وارفعهم تاني:
   ```powershell
   firebase deploy --only functions --project length-factory
   ```

## 7. شاشة المصنع وتطبيق المدير

```powershell
# شاشة المصنع على الويب (Hosting target "factory"، شوف security-setup.md)
$env:RECAPTCHA_SITE_KEY = "<site key>"; npm run deploy:factory

# تطبيق المدير: العملاء اللي بيفتحوه بيتوجهوا للموقع، فلازم عنوانه
flutter build apk --release --dart-define=SITE_URL=https://<الدومين> --dart-define=RECAPTCHA_SITE_KEY=<site key>
flutter build windows --release --dart-define=SITE_URL=https://<الدومين> --dart-define=RECAPTCHA_SITE_KEY=<site key>
```

## 8. الفحص بعد النشر

1. **الـ headers**: افتح `https://securityheaders.com/?q=https://<الدومين>`. المطلوب A+. الصفحات الثابتة فيها `'unsafe-inline'` للسكريبتات (Next محتاجها في الصفحات المتخزنة)، والصفحات اللي فيها بيانات العميل بتستخدم nonce و `strict-dynamic`.
2. **الأداء**: افتح PageSpeed Insights على `/` و `/models` وصفحة موديل، على Mobile. المطلوب LCP أقل من 2.5 ثانية، و Performance 90 أو أكتر، و Accessibility 95 أو أكتر. القياس ده هو المرجع، لأن القياس على جهاز التطوير وهو مشغّل الـ emulators بيطلع أبطأ من الحقيقة.
3. **السيناريوهات**: امشي على جدول السيناريوهات في `specs/001-customer-website-orders/quickstart.md` بحساب عميل تجريبي، وبعدين امسحه.
4. **الـ npm audit**:
   ```powershell
   npm audit --omit=dev
   ```
   المطلوب صفر ثغرات high أو critical.

## الرجوع (Rollback)

| المشكلة | الرجوع |
|:--|:--|
| الموقع | Console ← App Hosting ← **Rollouts** ← رجّع لآخر rollout سليم |
| الـ functions | ارفع الـ commit السابق: `git checkout <sha>`، وبعدين `firebase deploy --only functions` |
| الـ rules | Console ← Firestore ← **Rules** ← History ← رجّع النسخة السابقة |
| البيانات | `gcloud firestore import` من النسخة الاحتياطية في الخطوة 1 |
