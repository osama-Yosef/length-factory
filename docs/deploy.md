# النشر على الإنتاج (خطوات يعملها صاحب المشروع)

الخطوات دي بتشتغل على مشروع Firebase الحقيقي `length-factory` (خطة **Spark** المجانية) وعلى حساب Cloudflare بتاعك، فبتتعمل من جهازك وبحسابك، وبالترتيب ده.

قبل ما تبدأ لازم تكون خلّصت [security-setup.md](security-setup.md): Authentication، و reCAPTCHA Enterprise، و Cloudinary، والـ Worker.

| المهمة | الخطوة |
|:--|:--|
| T126 | 1 لـ 4: الترحيل، ورفع الـ indexes والـ rules |
| T127 | 5 لـ 7: التطبيقات، والموقع على Cloudflare Pages، والدومين |
| T125 / T124 | 8: فحص الـ headers والأداء بعد النشر |

## 0. التجهيز (مرة واحدة)

```powershell
firebase login
gcloud auth application-default login   # سكريبت الترحيل بيستخدم الصلاحيات دي
npm install
npm run build:shared
```

اتأكد إن كل الاختبارات خضرا قبل النشر (شوف `specs/001-customer-website-orders/quickstart.md`، جزء الاختبارات الآلية).

## 1. النسخة الاحتياطية

- الـ export الرسمي (`gcloud firestore export`) **محتاج Blaze**، فمش متاح على Spark.
- الترحيل نفسه **مابيمسحش** بيانات قديمة:
  - المدفوعات القديمة بتفضل في `payments`.
  - الرصيد القديم بيتنقل لـ `legacyBalance`.
  - كل الجديد بأرقام ثابتة، فلو شغلته تاني مابيكررش حاجة.
- لو عايز نسخة برضه: من Firebase Console ← Firestore، صدّر المجموعات المهمة (users، orders، payments) يدوياً، أو حوّل لـ Blaze يوم الترحيل بس وارجع لـ Spark بعده.

## 2. الترحيل: تجربة الأول (dry run)

```powershell
npm run migrate-v2 -w tools -- --project length-factory --dry-run
```

- السكريبت بيكتب `migration-report.json` في الفولدر اللي انت فيه. الملف ده فيه بيانات العملاء، فماتشاركوش ومايترفعش (الـ git بيتجاهله).
- **راجع التقرير بنفسك**:
  - عدد العملاء والطلبات والمدفوعات.
  - أي عميل رصيده مش مطابق لتاريخه (`mismatches`).
  - `publicCatalog`: عدد الموديلات المنشورة والعروض اللي هتظهر على الموقع.

## 3. الترحيل الحقيقي

بعد ما توافق على التقرير:

```powershell
# لو مفيش mismatches
npm run migrate-v2 -w tools -- --project length-factory

# لو فيه mismatches ووافقت تتسجل كتسويات في الكشف
npm run migrate-v2 -w tools -- --project length-factory --reconcile
```

- السكريبت بيرفض يكمل من غير `--reconcile` لو فيه أي رصيد مش مطابق.
- في الآخر بيكتب المستندين اللي الموقع بيقراهم:
  - `publicConfig/delivery`: إعدادات التسليم وعدد الطلبات المفتوحة.
  - `publicCatalog/current`: الكتالوج.
- بعد كده تطبيق المدير بيحدّثهم لوحده مع كل حفظ.

## 4. رفع الـ indexes ثم الـ rules

```powershell
firebase deploy --only firestore:indexes --project length-factory
# استنى لحد ما كل الـ indexes تبقى "Enabled" في Console ← Firestore ← Indexes

firebase deploy --only firestore:rules --project length-factory
```

> **مهم**: الـ rules الجديدة بتمنع النسخة القديمة من التطبيق إنها تكتب الرصيد والطلبات مباشرة. ارفعها في نفس اليوم اللي هتنزّل فيه النسخة الجديدة من التطبيق (الخطوة 5)، في وقت مافيش فيه شغل.

## 5. تطبيق المدير وشاشة المصنع

```powershell
# شاشة المصنع على الويب (Firebase Hosting، target "factory")
$env:RECAPTCHA_SITE_KEY = "<site key>"; npm run deploy:factory

# تطبيق المدير
flutter build apk --release --dart-define=SITE_URL=https://<الدومين> --dart-define=RECAPTCHA_SITE_KEY=<site key> --dart-define=UPLOAD_SIGNER_URL=https://lf-upload-signature.<حسابك>.workers.dev
flutter build windows --release --dart-define=SITE_URL=https://<الدومين> --dart-define=RECAPTCHA_SITE_KEY=<site key> --dart-define=UPLOAD_SIGNER_URL=https://lf-upload-signature.<حسابك>.workers.dev
```

- **`UPLOAD_SIGNER_URL`**: عنوان الـ Worker (security-setup.md، خطوة 5). من غيره رفع الصور هيفشل.
- **`SITE_URL`**: العملاء اللي بيفتحوا التطبيق بيتوجهوا للموقع.
- **الموافقة التلقائية**: التطبيق وهو مفتوح بيوافق لوحده على طلبات العملاء الموثّقين، بالسعر الحالي. لو السعر اتغير عن اللي العميل شافه، الطلب بيستنى موافقتك. سيبه مفتوح على جهاز المكتب وقت الشغل.

## 6. الموقع على Cloudflare Pages

1. **أول مرة بس**: Cloudflare Dashboard ← **Workers & Pages** ← **Create** ← **Pages** ← **Connect to Git** ← اختار الـ repo.
   - Production branch: `main`.
   - Framework preset: **None**.
   - Build command: `npm run build:shared && npm run build -w site`
   - Build output directory: `site/out`
   - Root directory: سيبه فاضي (جذر الـ repo).
2. **Settings** ← **Variables and Secrets** (Production):

   | الاسم | النوع | منين |
   |:--|:--|:--|
   | `NODE_VERSION` | Text | `22` |
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | Text | Firebase Console ← ⚙️ Project settings ← تطبيق الويب |
   | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Text | نفس المكان |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Text | `length-factory` |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | Text | نفس المكان |
   | `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Text | نفس المكان |
   | `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Text | `dytgdp642` |
   | `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | Text | الـ Site key (security-setup.md، خطوة 3) |
   | `APP_CHECK_DEBUG_TOKEN` | **Secret** | توكن الـ build (security-setup.md، خطوة 3) |
   | `NEXT_PUBLIC_SITE_URL` | Text | اختياري. عنوان الموقع لو مختلف عن `https://length-factory.pages.dev` |
   | `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Text | اختياري. كود التحقق من Search Console (الخطوة 7.1) |

   القيم اللي بتبدأ بـ `NEXT_PUBLIC_` بتبقى جوه الصفحات وده عادي، لأنها مش أسرار. السر الوحيد هو `APP_CHECK_DEBUG_TOKEN`، وده بيتستخدم وقت الـ build بس.
3. **Save and Deploy**. بعد كده أي push على `main` بيعمل deploy لوحده.

### الموديلات والأسعار الجديدة

- الصفحات ثابتة، بس كل صفحة بتقرا الكتالوج الحالي أول ما تفتح. يعني تغيير سعر أو عرض بيبان على طول من غير build.
- الموديل الجديد بيظهر على طول في `/models`، وصفحته بتفتح من غير build (عن طريق `404.html`). اعمل build بعدها عشان صفحته تبقى ثابتة وتظهر في جوجل:
  - Pages ← المشروع ← **Settings** ← **Builds** ← **Deploy hooks** ← اعمل hook اسمه `catalog`، واحفظ الرابط عندك (ماتشاركوش).
  - بعد إضافة موديل:
    ```powershell
    Invoke-WebRequest -Method Post -Uri "<رابط الـ deploy hook>"
    ```

## 7. الدومين

1. Pages ← المشروع ← **Custom domains** ← ضيف الدومين.
   - لو الدومين على Cloudflare، الـ DNS بيتظبط لوحده.
   - لو برّه Cloudflare، اعمل الـ CNAME اللي بيطلبه.
2. ضيف الدومين في:
   - **Authentication ← Settings ← Authorized domains**
   - الدومينات المسموحة لمفتاح **reCAPTCHA Enterprise** (Google Cloud Console ← reCAPTCHA ← المفتاح ← Edit)
3. لو `SITE_URL` في تطبيق المدير اتغير، ابنيه تاني (الخطوة 5).
4. في Pages ← **Variables and Secrets**، غيّر `NEXT_PUBLIC_SITE_URL` للدومين الجديد (من غير `/` في الآخر)، وأعد البناء. ده بيغيّر الـ canonical والـ sitemap.
5. في Search Console ضيف الدومين الجديد كـ property تانية، وابعت الـ sitemap بتاعه (الخطوة 7.1).

### 7.1 جوجل (Search Console)

الموقع بيطلع `sitemap.xml` و`robots.txt` لوحده مع كل build. صفحات العميل (السلة، الطلبات، الحساب، الدخول) مقفولة قدام جوجل.

1. افتح https://search.google.com/search-console ← **Add property** ← **URL prefix** ← اكتب عنوان الموقع، زي `https://length-factory.pages.dev/`.
2. اختار طريقة التحقق **HTML tag**. هيديك سطر زي `<meta name="google-site-verification" content="ABC123…" />`. انسخ اللي بين علامتين التنصيص بعد `content=` بس.
3. Pages ← **Variables and Secrets** ← ضيف `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` (Text) بالقيمة دي، وأعد البناء (Deploy hook أو Retry).
4. ارجع Search Console ودوس **Verify**.
5. **Sitemaps** ← اكتب `sitemap.xml` ← **Submit**.
6. اختياري: **URL inspection** ← حط رابط الرئيسية ← **Request indexing**. الظهور في نتايج البحث بياخد من أيام لكام أسبوع.

## 8. الفحص بعد النشر

1. **الـ headers**: افتح `https://securityheaders.com/?q=https://<الدومين>`. المطلوب A+.
   - الـ headers بتيجي من `site/public/_headers`.
   - كل صفحة فيها CSP في `<meta>` بيسمح بس بالسكريبتات بتاعتها بالظبط (hashes).
2. **الأداء**: افتح PageSpeed Insights على `/` و `/models` وصفحة موديل، على Mobile.
   - المطلوب: LCP أقل من 2.5 ثانية، و Performance 90 أو أكتر، و Accessibility 95 أو أكتر.
   - القياس ده هو المرجع، لأن القياس على جهاز التطوير وهو مشغّل الـ emulators بيطلع أبطأ من الحقيقة.
3. **السيناريوهات**: امشي على جدول السيناريوهات في `specs/001-customer-website-orders/quickstart.md` بحساب عميل تجريبي، وبعدين امسحه.
4. **رفع صورة**: من التطبيق، ارفع صورة لموديل، واتأكد إنها ظاهرة في Cloudinary تحت `length_factory/models/...`.
5. **الـ npm audit**:
   ```powershell
   npm audit --omit=dev
   ```
   المطلوب صفر ثغرات high أو critical.

## الرجوع (Rollback)

| المشكلة | الرجوع |
|:--|:--|
| الموقع | Pages ← المشروع ← **Deployments** ← آخر deploy سليم ← **Rollback** |
| الـ Worker | `npx wrangler rollback` من `workers/upload-signature` |
| الـ rules | Console ← Firestore ← **Rules** ← History ← رجّع النسخة السابقة (والتطبيق القديم يرجع يشتغل) |
| الكتالوج على الموقع | افتح أي موديل في التطبيق واحفظه: `publicCatalog/current` بيتبني من جديد |
