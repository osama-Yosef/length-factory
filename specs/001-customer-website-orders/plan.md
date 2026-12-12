# Implementation Plan: موقع العملاء وتطوير تطبيق الإدارة وشاشة التصنيع

**Branch**: `001-customer-website-orders` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-customer-website-orders/spec.md`

## Summary

هنعمل موقع عملاء عربي، تصميمه حديث وفيه أنيميشن. العميل بيعمل حساب، والموقع بيفتكره 30 يوم. يتصفح موديلات أجسام المكاوي البخار، ولكل موديل تخانات بأسعارها، ولون جسم ولون كماليات ممكن يكون عليهم زيادة. الصورة بتتلوّن لحظياً بطريقة الماسكين، وبعدين يطلب على الحساب ويتابع طلبه وكشف حسابه.

**القرارات التقنية** (اختارها صاحب المشروع، والتفاصيل في [research.md](./research.md)):

| الجزء | الاختيار |
|:--|:--|
| الموقع | **Next.js + Motion** على Firebase App Hosting |
| البيانات | نفس **Firebase** |
| العمليات الحساسة | **Cloud Functions**: حساب السعر، التأكيد، الموافقة، الدفعات، مراحل التصنيع، نسخة التصنيع من غير أسعار |
| شاشة التصنيع | **Flutter واحد** لويندوز وأندرويد والويب |
| تلوين الصورة | **صورة أساسية + ماسكين** |

**تطبيق Flutter** بيتحوّل لأداة المدير:
- يستقبل طلبات الموقع ويوافق عليها، ويبعتها واتساب أو يطبعها.
- يدير الكتالوج الجديد والعروض.
- يدير الحسابات عن طريق سجل حركات مش بيتعدّل.

**الأمان** بيتقفل على مستوى السيرفر والقواعد، مش الواجهة بس: App Check، و Identity Platform، وتحديد المحاولات، وسجل أمان. ده بيقفل 4 ثغرات موجودة في النظام الحالي.

## Technical Context

| | |
|:--|:--|
| **Language/Version** | TypeScript 5.x (الموقع، والـ Functions، والحزمة المشتركة). Dart 3.3+ مع Flutter 3.24+ (التطبيق وشاشة التصنيع) |
| **Primary Dependencies** | Web: Next.js 16 (App Router)، React 19، Tailwind CSS 4، Motion 12، Firebase JS SDK، Zod، TanStack Query. Functions: firebase-functions v6 (2nd gen)، firebase-admin، Zod. Flutter: الموجود، ومعاه `cloud_functions` و `url_launcher` و `firebase_app_check` |
| **Storage** | Cloud Firestore (`eur3`)، و Cloudinary للصور برفع موقّع، و Secret Manager للأسرار |
| **Testing** | Vitest، و Firebase Emulator Suite، و `@firebase/rules-unit-testing`، و Testing Library، و Playwright، و Lighthouse CI. وفي Flutter: `flutter_test` و `bloc_test` و `mocktail` و `fake_cloud_firestore` |
| **Target Platform** | الموقع: المتصفحات الحديثة (آخر نسختين من Chrome و Safari و Edge و Firefox، و Safari على iOS 16+). شاشة التصنيع: Web و Windows 10+ و Android 8+. السيرفر: Cloud Functions `europe-west1` و App Hosting `europe-west4` |
| **Project Type** | Web app، ومعاه backend serverless، وتطبيق موبايل وديسكتوب موجود |
| **Performance Goals** | LCP < 2.5s على 4G (SC-003)، وتغيير اللون < 1s (SC-002)، وأنيميشن 60fps، والتحديث اللحظي < 5s (SC-004) |
| **Constraints** | عربي و RTL، و WCAG 2.2 AA، ومافيش أي سعر يوصل لجهاز العامل، والفلوس بالقروش كأرقام صحيحة، وأي عملية فلوس في transaction واحدة |
| **Scale/Scope** | حوالي 500 عميل، و 10 لـ 100 طلب في اليوم، و 2 لـ 10 عمال، و 20 لـ 50 موديل. حوالي 12 صفحة في الموقع، و 14 callable، و 6 triggers |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

ملف `.specify/memory/constitution.md` لسه قالب فاضي ومافيش فيه مبادئ. فالبوابات مأخوذة من المبادئ اللي التطبيق الحالي ماشي عليها (README → Key decisions)، ومعاها متطلبات الأمان في الـ spec.

| # | البوابة | قبل التصميم | بعد التصميم |
|:-:|:--|:-:|:-:|
| G1 | منطق الـ domain من غير Firebase: الحساب والحالات والتحقق tests من غير emulator | ✅ | ✅ `packages/shared` بحت، و `lib/features/*/domain` في Flutter |
| G2 | أي عملية فيها فلوس أو مخزون في transaction واحدة | ✅ | ✅ `placeOrder` و `approveOrder` و `cancelOrder` و `recordPayment` و `adjustBalance` |
| G3 | سطور الطلب نسخة ثابتة وقت الطلب | ✅ | ✅ `OrderLine` في data-model |
| G4 | الصلاحيات تتفحص في قاعدة البيانات نفسها | ⚠️ الحالي فيه 4 ثغرات | ✅ اتقفلوا في [firestore-access.md](./contracts/firestore-access.md) |
| G5 | Clean Architecture في Flutter (data/domain/presentation)، و Cubit، و GetIt | ✅ | ✅ الـ features الجديدة ماشية على نفس الهيكل |
| G6 | كل حاجة متغطية بـ tests | ✅ | ✅ R13، وكل صف صلاحية ليه test |
| G7 | مافيش أسرار جوه الكود اللي بيوصل لجهاز المستخدم (FR-050) | ⚠️ `uploadPreset` غير موقّع | ✅ رفع موقّع (R8)، والأسرار في Secret Manager |

**النتيجة**: PASS. التحذيرين ⚠️ ثغرات في النظام الحالي، والتصميم ده بيقفلهم، فمش مخالفة.

> اقتراح: نشغّل `/speckit-constitution` ونثبّت G1 لـ G7 كمبادئ رسمية للمشروع.

## Project Structure

### Documentation (this feature)

```text
specs/001-customer-website-orders/
├── spec.md
├── plan.md              # الملف ده
├── research.md          # القرارات R1–R14
├── data-model.md        # المجموعات والحقول والحالات
├── quickstart.md        # التشغيل المحلي وسيناريوهات التحقق
├── contracts/
│   ├── callable-functions.md
│   ├── firestore-access.md
│   └── website-ui.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (لسه مااتعملش)
```

### Source Code (repository root)

```text
length-factory/
├── package.json                    # npm workspaces: web, functions, packages/*
├── firebase.json                   # + functions, apphosting, hosting:factory, emulators
├── firestore.rules                 # بيتعاد كتابته حسب firestore-access.md
├── firestore.indexes.json          # + الفهارس الجديدة
├── emulator-seed/                  # بيانات تجريبية للـ emulators (جديد)
│
├── packages/shared/                # TypeScript بحت (جديد)
│   ├── src/pricing.ts              # unitPrice, offers, totals
│   ├── src/delivery.ts             # estimatedDays, readyDate (Africa/Cairo, Friday off)
│   ├── src/schemas.ts              # Zod: cart, order input, model, offer…
│   ├── src/status.ts               # OrderStatus + transitions + customer labels
│   └── test/fixtures/pricing-cases.json   # مشتركة مع Flutter
│
├── functions/                      # Cloud Functions 2nd gen (جديد)
│   ├── src/callables/{customer,admin,worker}/*.ts
│   ├── src/triggers/*.ts
│   ├── src/scheduled/*.ts
│   ├── src/lib/{rateLimit,audit,idempotency,errors,appCheck}.ts
│   ├── src/scripts/migrate-v2.ts
│   └── test/{unit,integration,rules}/
│
├── site/                           # Next.js (جديد). مش `web/` عشان Flutter بيستخدم `web/` لنسخة الويب
│   ├── apphosting.yaml
│   ├── middleware.ts               # CSP nonce, auth redirects
│   ├── src/app/(public)/{page,models,models/[slug],offers}/
│   ├── src/app/(auth)/{login,register,reset-password}/
│   ├── src/app/(account)/{cart,orders,orders/[id],account}/
│   ├── src/app/api/revalidate/route.ts
│   ├── src/components/{model-preview,cart,motion,ui}/
│   ├── src/lib/{firebase,session,cloudinary}.ts
│   └── tests/{unit,e2e}/
│
├── lib/                            # Flutter (موجود)
│   ├── main.dart                   # Admin + Worker (العميل اتشال من الـ shell)
│   ├── main_factory.dart           # (جديد) مدخل شاشة التصنيع بس، للويب
│   ├── core/services/functions_client.dart     # (جديد) غلاف للـ callables + mapping للأخطاء
│   └── features/
│       ├── catalog/                # (جديد) models, thicknesses, colors, masks, combo images
│       ├── offers/                 # (جديد) عروض وباكدجات
│       ├── orders/                 # (تعديل) الحالات الجديدة، approve/reject، WhatsApp، work order PDF
│       ├── production/             # (جديد بدل worker_queue) طابور + 3 أزرار + undo
│       ├── accounts/               # (تعديل) ledger, verify, adjust, suspend via callables
│       ├── dashboard/              # (تعديل) بانتظار الموافقة، ضغط التصنيع
│       └── products/               # (legacy، للقراءة بس)
└── test/                           # Flutter tests (موجود + جديد)
```

**Structure Decision**: Monorepo بثلاث وحدات جديدة (`packages/shared` و `functions` و `web`) جنب تطبيق Flutter الموجود. شاشة التصنيع مش مشروع منفصل: هي مدخل تاني (`main_factory.dart`) لنفس كود Flutter، وبيتنشر على Firebase Hosting site اسمه `factory`.

## مراحل التنفيذ المقترحة

دي ترتيب الـ tasks اللي هيطلعها `/speckit-tasks`. كل مرحلة ينفع تتسلم وتتجرب لوحدها.

| المرحلة | المحتوى | Stories |
|:--|:--|:--|
| **0. الأساس** | Blaze و Identity Platform و App Check، والـ workspaces، و `packages/shared` بالـ tests، والـ emulators والـ seed، والقواعد الجديدة وtests ليها، وسكريبت الترحيل | — |
| **1. الكتالوج والطلب** | إدارة الموديلات في التطبيق (تخانات، ألوان، ماسكات، صور التركيبات)، والموقع (الرئيسية، الموديلات، صفحة الموديل بالمعاينة، السلة)، والتسجيل، و `placeOrder` | US1, US5 |
| **2. التصنيع** | `productionOrders`، وشاشة التصنيع Flutter (Windows و Android و Web)، و `advance` و `undo` | US3 |
| **3. الحساب والمتابعة** | جلسة 30 يوم، وطلباتي، و Timeline، وكشف الحساب، وفي التطبيق: approve/reject، و ledger، والدفعات والتسويات | US2, US6 |
| **4. الإدارة** | قايمة الطلبات بالفلاتر، والواتساب، وأمر الشغل، والـ dashboard | US4 |
| **5. العروض** | خصومات وباكدجات في التطبيق، وقسم العروض في الموقع، والانتهاء التلقائي | US7 |
| **6. التقوية والإطلاق** | Lighthouse، و `/security-review`، و headers A+، والترحيل على البيانات الحقيقية، وشيل شاشات العميل وسلته من التطبيق، والدومين | — |

## مخاطر ومتابعة

| الخطر | التخفيف |
|:--|:--|
| ترحيل الأرصدة القديمة (`double` بالجنيه) ممكن يطلّع فروق | السكريبت بيعمل dry-run بتقرير الفروق، ومابيكتبش غير لما المدير يوافق على التقرير |
| App Check مالوش provider رسمي لويندوز | debug tokens مسجّلة لأجهزة المصنع بس، وبتتراجع كل 90 يوم |
| جودة الماسكات بتحدد جودة التلوين | دليل للمدير في التطبيق (مقاس واحد، خلفية شفافة)، وفحص للمقاسات وقت الرفع |
| تفعيل Identity Platform تغيير على مستوى المشروع | بيتعمل في مرحلة 0 على مشروع تجريبي الأول، وبعدين على `length-factory` |

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|:--|:--|:--|
| لغة تانية (TypeScript) جنب Dart | الموقع والـ Functions | Flutter Web ضعيف في الأداء والـ SEO للموقع، و Functions بـ Dart مش مدعومة رسمياً |
| منطق السعر متكرر في TypeScript و Dart | التطبيق بيعرض الأسعار للمدير | الـ fixtures المشتركة (`pricing-cases.json`) بتضمن إن النسختين بيطلعوا نفس النتيجة، والسيرفر هو المرجع الوحيد للسعر النهائي |
| مجموعة `productionOrders` مكررة من `orders` | Firestore مابيقدرش يخفي حقول جوه المستند (FR-037) | قراءة `orders` مع إخفاء الأسعار في الواجهة بس بيسرّب الأسعار في الـ network |

## تحديث 2026-12-12: الخطة المجانية (Spark)

صاحب المشروع طلب التشغيل ببلاش (التعديلات في [spec.md](./spec.md#تعديل-2026-12-12-التشغيل-على-الخطة-المجانية-spark)). المعمارية بقت كده:

| الجزء | قبل (Blaze) | بعد (Spark، كله مجاني) |
|:--|:--|:--|
| الموقع | Next.js على App Hosting، و ISR، و nonce CSP | Next.js `output: 'export'` على **Cloudflare Pages**، والكتالوج من `publicCatalog/current`، و CSP بـ hashes لكل صفحة (`_headers` و meta) |
| العمليات الحساسة | 15 callable و 5 triggers و 2 scheduled | **مفيش**. الكتابات بقت مباشرة من الأجهزة، و **Firestore rules** بتتحقق من كل كتابة (الشكل، والصلاحية، وترتيب الحالات، وحساب الرصيد بـ `getAfter`) |
| حساب السعر | `packages/shared` على السيرفر | `lib/features/catalog/domain/pricing.dart` في تطبيق المدير، ونفس حالات الاختبار المشتركة مع `packages/shared` (`fixtures/pricing-cases.json`) |
| العملاء الموثّقين | `placeOrder` بيحوّل الطلب للمصنع | `AutoApprover` في تطبيق المدير بيوافق وهو مفتوح |
| الجلسات | Admin SDK بيلغي التوكنات | الـ rules بتقارن `request.auth.token.auth_time` بـ 30 يوم وبـ `sessions/{uid}.signedOutAt` |
| رفع الصور | `getUploadSignature` | **Cloudflare Worker** (`workers/upload-signature`)، بيتحقق من Firebase ID token ومن دور المدير قبل ما يوقّع |
| App Check | reCAPTCHA Enterprise | **reCAPTCHA v3** للويب و Play Integrity لأندرويد، والإجبار على Firestore |
| السكريبتات | جوه `functions/` | الترحيل والـ seed بيشتغلوا من جهاز المالك بـ Admin SDK (مسموح على Spark) |

**المحذوف**: `functions/src/callables` و `triggers` و `scheduled`، و `site/apphosting.yaml`، و `/api/revalidate`، و `src/proxy.ts`. الترحيل (`migrate-v2`) والـ seed بيفضلوا.

**البوابات بعد التعديل**:

| # | البوابة | الحالة |
|:-:|:--|:--|
| G2 | أي عملية فلوس في عملية واحدة | ✅ batched write واحدة، والـ rules بترفض أي رصيد مش مطابق للحركة اللي في نفس الـ batch |
| G4 | الصلاحيات في قاعدة البيانات | ✅ بقت **كلها** في الـ rules، وكل صف ليه test |
| G7 | مفيش أسرار في كود الأجهزة | ✅ سر Cloudinary في الـ Worker بس |
| جديد G8 | محدش غير المدير يكتب سعر أو رصيد أو دفعة | ✅ rules tests لكل دور |
