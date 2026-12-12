---

description: "Tasks for 001-customer-website-orders"
---

# Tasks: موقع العملاء وتطوير تطبيق الإدارة وشاشة التصنيع

**Input**: Design documents from `/specs/001-customer-website-orders/`

**Prerequisites**: [plan.md](./plan.md)، [spec.md](./spec.md)، [research.md](./research.md)، [data-model.md](./data-model.md)، [contracts/](./contracts/)، [quickstart.md](./quickstart.md)

## Decisions (2026-12-10، اختارها صاحب المشروع)

| القرار | الاختيار |
|:--|:--|
| الاتجاه البصري | **صناعي فاخر**: خلفية داكنة (graphite)، ولمسة معدنية، والأزرق والبرتقالي بتوع اللوجو كألوان أساسية، وإضاءة استوديو على المنتج، وتفاصيل زجاجية خفيفة |
| الاختبارات | **الأول للفلوس والأمان**: tests قبل الكود لـ `packages/shared` والقواعد والـ Cloud Functions. واختبارات الواجهة (e2e و widget) في مرحلة Polish |
| أول إطلاق (MVP) | **US1 + US3 + US2**: الطلب، والتصنيع، والحساب |
| شاشات العميل في التطبيق | **تتشال بعد إطلاق الموقع** (T121) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: ينفع يتنفذ بالتوازي مع غيره (ملفات مختلفة، ومش معتمد على مهمة لسه ماخلصتش).
- **[Story]**: السيناريو اللي المهمة تبعه (US1 لـ US7 من spec.md).

## ترتيب المراحل

السيناريوهات اللي أولويتها P1 جت الأول بالترتيب ده: US1، ثم US3، ثم US2. ده عشان الطلب لازم يوصل التصنيع قبل ما نتابعه. بعدهم P2 بالترتيب: US5، ثم US6، ثم US4. وفي الآخر P3: US7.

**ملاحظة على MVP**: إدارة الكتالوج في التطبيق (US5) مش جزء من MVP. فـ MVP بيستخدم سكريبت استيراد للكتالوج (T020)، والمدير يقدر يضيف موديلات من ملف JSON لحد ما US5 يخلص.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: الـ monorepo والأدوات وإعدادات Firebase

- [X] T001 Create root `package.json` with npm workspaces `["site", "functions", "packages/*"]`, scripts `emulators`, `test`, `lint`, `typecheck`, plus `.nvmrc` (`22`) and `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, ES2022) at repository root
- [X] T002 [P] Scaffold `packages/shared/` (package.json name `@lf/shared`, tsconfig extending base, Vitest config, `src/index.ts`) per plan.md structure
- [X] T003 [P] Scaffold `functions/` (Node 22, TypeScript, `firebase-functions` v6, `firebase-admin`, `zod`, Vitest; `src/index.ts` exporting nothing yet; build to `lib/`) and depend on `@lf/shared`
- [X] T004 [P] Scaffold `site/` with Next.js 16 App Router + TypeScript + Tailwind CSS 4 + ESLint (`npx create-next-app@latest web --ts --tailwind --app --src-dir --eslint --no-import-alias`), then add `motion`, `firebase`, `zod`, `@tanstack/react-query`, `@lf/shared`
- [X] T005 [P] Configure shared ESLint flat config and Prettier at repository root (`eslint.config.mjs`, `.prettierrc`), and add `.gitignore` entries for `functions/lib`, `site/.next`, `emulator-data/`, `.env*.local` — *Done with deviation: ESLint stays per-workspace (Next.js ESLint 10 config in `site/`); `functions` and `packages/shared` rely on `tsc --strict`. Root has Prettier only, to avoid ESLint 9/10 conflicts.*
- [X] T006 Update `firebase.json`: add `functions` (source `functions`, predeploy build), `hosting` target `factory` (public `build/web`, SPA rewrite), `emulators` (auth 9099, firestore 8080, functions 5001, hosting 5050, ui 4000), and keep existing `firestore` + `flutter` blocks
- [X] T007 [P] Add Flutter dependencies `cloud_functions`, `firebase_app_check`, `url_launcher` to `pubspec.yaml` and run `flutter pub get`
- [X] T008 [P] Create `site/apphosting.yaml` (runConfig: minInstances 0, maxInstances 4, region `europe-west4`; env `NEXT_PUBLIC_FIREBASE_*` values; secrets `REVALIDATE_SECRET`, `CLOUDINARY_API_SECRET` from Secret Manager)
- [X] T009 [P] Add GitHub Actions workflow `.github/workflows/ci.yml`: npm ci, lint, typecheck, `npm test -w packages/shared`, functions + rules tests on emulators, `flutter analyze`, `flutter test`

**Checkpoint**: `npm install`، و `npm run typecheck`، و `flutter analyze` يعدّوا من غير أخطاء.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: منطق السعر والحالات، والقواعد، والبنية الأساسية للـ Functions والموقع والتطبيق

**⚠️ CRITICAL**: مافيش أي سيناريو يبدأ قبل ما المرحلة دي تخلص.

### Tests first: shared domain (اختيار "الأول للفلوس والأمان")

- [X] T010 [P] Write pricing fixtures `packages/shared/test/fixtures/pricing-cases.json`. Cover:
  - **Thickness only**: unit price = thickness price.
  - **One surcharge**: body color surcharge.
  - **Two surcharges**: both colors carry a surcharge.
  - **Percent discount**: percent offer capped at 90.
  - **Amount discount**: amount offer per unit.
  - **Bundle without surcharges**: `allowSurcharges=false`.
  - **Bundle with surcharges**: `allowSurcharges=true`.
  - **Overlapping discounts**: the larger one wins.
  - **Expired offer**: ignored.

  All amounts are integer cents.
- [X] T011 [P] Write failing tests `packages/shared/test/pricing.test.ts` that run every case in `pricing-cases.json` against `computeUnitPrice`, `applyOffer`, `computeCartTotals`
- [X] T012 [P] Write failing tests `packages/shared/test/delivery.test.ts`:
  - Formula: `estimatedDays = clamp(baseDays + floor(openOrders / ordersPerExtraDay), baseDays, maxDays)`.
  - Defaults: `baseDays` 3, `maxDays` 8, `ordersPerExtraDay` 5.
  - Ready date: skips Friday in `Africa/Cairo`.
  - Overflow: `overCapacity` is true when `openOrders` exceeds 8-day capacity.
- [X] T013 [P] Write failing tests `packages/shared/test/status.test.ts`:
  - Allowed transitions:
    - `awaiting_approval → in_production|rejected|cancelled`
    - `in_production → ready|cancelled`
    - `ready → delivered|cancelled`
  - Step order: `cut → weld → paint`.
  - Customer labels: one per stage, exactly as in data-model.md "اللي بيظهر للعميل".
- [X] T014 [P] Write failing tests `packages/shared/test/schemas.test.ts` for the Zod schemas. Each schema is `.strict()` and rejects unknown keys:
  - **Cart**: `lines` max 50; `quantity` 1..999 for model lines and 1..99 for bundles; `note` ≤ 300.
  - **Register**: `phone` `^01[0125]\d{8}$`; `password` 8..128; `name` 2..60.
  - **`placeOrder`**: `customerNote` ≤ 1000.
  - **`adjustBalance`**: `reason` 3..300.

### Shared domain implementation

- [X] T015 [P] Implement `packages/shared/src/pricing.ts`: `unitPrice = thickness.priceCents + bodyColor.surchargeCents + accessoryColor.surchargeCents`, offer application (one offer per line, largest discount wins), bundle pricing, totals (subtotal, discount, total) in integer cents. Make T011 pass
- [X] T016 [P] Implement `packages/shared/src/delivery.ts` (estimatedDays, estimatedReadyDate with working days, Friday off, `Africa/Cairo`, overCapacity) to make T012 pass
- [X] T017 [P] Implement `packages/shared/src/status.ts` (OrderStatus enum, transition table, production step order, Arabic customer labels) to make T013 pass
- [X] T018 [P] Implement `packages/shared/src/schemas.ts` (Zod schemas for ModelDoc, ThicknessOption, ColorOption `hex /^#[0-9A-F]{6}$/i` `surchargeCents >= 0`, OfferDoc, CartDoc, callable inputs from contracts/callable-functions.md) to make T014 pass; export all from `packages/shared/src/index.ts`
- [X] T019 Implement `packages/shared/src/format.ts` (cents → `"1,250.00 ج.م"` Arabic-Egypt formatting, Arabic-Indic digits optional flag) and export it

### Data, rules and emulators

- [X] T020 Create catalog import script `functions/src/scripts/import-catalog.ts`:
  - **Input**: reads a JSON file of models and validates it with `ModelDoc` from `@lf/shared`.
  - **Output**: upserts into `models/{id}` with `status:"published"`.
  - **Purpose**: MVP catalog source until US5 ships.
- [X] T021 Create emulator seed `emulator-seed/` and document it in `emulator-seed/README.md` (emulator-only fake credentials). Seed contents:
  - **Users**: 1 admin, 1 worker, 1 verified customer, 1 unverified customer.
  - **Model**: "طوله ساقط".
    - Thicknesses: 1 مم, 1.5 مم, 2 مم.
    - Body colors: 3, one of them with `surchargeCents: 1500`.
    - Accessory colors: 3.
    - Images: base image + 2 masks of identical size.
  - **Offers**: 1 discount offer, 1 bundle.
  - **Settings**: `settings/delivery` with the defaults.
- [X] T022 Write failing rules tests `functions/test/rules/access.test.ts` with `@firebase/rules-unit-testing`, one test per row of contracts/firestore-access.md, including the 6 "تغييرات عن القواعد الحالية" (customer cannot write `balanceCents`, cannot touch `products.quantity`, worker cannot read `orders`, customer cannot create `orders`/`users`, suspended users denied)
- [X] T023 Rewrite `firestore.rules` per contracts/firestore-access.md:
  - Helpers: `isActive()`, `role()`.
  - Cart schema validation.
  - `sessions` rule: `lastSeenAt == request.time` only.
  - Make T022 pass.
- [X] T024 [P] Add new indexes from data-model.md "Indexes (additions)" to `firestore.indexes.json`
- [X] T025 Write migration script `functions/src/scripts/migrate-v2.ts` per research.md R14, with a `--dry-run` mode that writes `migration-report.json`. Steps:
  1. Convert `double` balances to `balanceCents`.
  2. Map legacy order statuses (`pending|preparing → in_production`, `completed → delivered`, `cancelled → cancelled`) and set `legacy:true`.
  3. Build `productionOrders` for active orders.
  4. Copy `payments` → `ledger` as `payment` entries, and create `order_charge` entries.
  5. Mark existing customers `verified:true`.
  6. Report any customer whose ledger sum ≠ balance, without auto-fixing.
- [X] T026 [P] Write tests `functions/test/scripts/migrate-v2.test.ts` on the emulator with legacy fixtures (balance mismatch reported, statuses mapped, idempotent re-run)

### Cloud Functions infrastructure

- [X] T027 [P] Implement `functions/src/lib/errors.ts`:
  - `appError(reason)` returns `HttpsError` with a generic Arabic message.
  - `reason` is restricted to the fixed list in contracts/callable-functions.md.
  - Unknown errors are logged to Cloud Logging and returned as `INTERNAL` with no details (FR-048).
- [X] T028 [P] Implement `functions/src/lib/auth.ts` (`requireUser(ctx)` loads `users/{uid}`, rejects `ACCOUNT_SUSPENDED` when `isActive==false`; `requireRole(ctx, "admin"|"worker"|"customer")`)
- [X] T029 [P] Implement `functions/src/lib/rateLimit.ts`:
  - Fixed-window counter in `rateLimits/{key}`, updated inside a transaction.
  - Signature: `limit(key, max, windowSec)`.
  - On rejection: throws `RATE_LIMITED` and logs a `rate_limited` security event.
- [X] T030 [P] Implement `functions/src/lib/audit.ts` (`logSecurityEvent(type, {actor, targetUid, ipHash, userAgent, details})` writing `securityEvents` with `expireAt = now + 365d`; `ipHash` = SHA-256(ip + salt secret `AUDIT_SALT`))
- [X] T031 [P] Implement `functions/src/lib/idempotency.ts` (`withIdempotency(uid, key, fn)` stores result in `idempotency/{uid}_{key}` inside the same transaction; returns stored result on repeat)
- [X] T032 [P] Implement `functions/src/lib/callable.ts` wrapper `secureCallable({schema, role, rateLimit}, handler)`:
  - Sets `region: europe-west1` and `enforceAppCheck: true`.
  - Parses input with `schema.strict()`.
  - Calls `requireRole`.
  - Applies the rate limit.
  - Maps errors through `errors.ts`.
- [X] T033 Implement `functions/src/lib/ledger.ts` (`postLedgerEntry(tx, {customerId, type, amountCents, orderId?, reason?, note?, actor})` updates `users.balanceCents`, `totalChargedCents`/`totalPaidCents`, writes immutable `ledger` doc with `balanceAfterCents`) — used by every money operation (G2)
- [X] T034 Implement `functions/src/lib/production.ts`:
  - `createProductionOrder(tx, order)`: builds a price-free copy for workers.
    - Allowed fields: `orderNumber`, `customerName`, `lines {modelName, thicknessLabel, bodyColor{name,hex}, accessoryColor{name,hex}, quantity, note}`, `customerNote`, `queuedAt`, `stage:"cutting"`.
    - Bundles are expanded into their lines.
    - The copy contains NO price, balance, `customerId` or phone.
  - `removeProductionOrder(tx, id)`.
  - `adjustOpenOrders(tx, delta)`: also updates `stats/production.overCapacity`.
- [X] T035 [P] Write failing tests `functions/test/unit/production.test.ts` asserting the production copy contains none of: `unitPriceCents`, `lineTotalCents`, `totalCents`, `subtotalCents`, `discountCents`, `customerId`, `customerPhone`
- [X] T036 Implement trigger `functions/src/triggers/onProductionStatsWrite.ts` (recompute `publicConfig/delivery.estimatedDays` from `stats/production` + `settings/delivery` using `@lf/shared/delivery`)
- [X] T037 [P] Implement `functions/src/scripts/setup-secrets.md` checklist + `firebase functions:secrets:set` commands for `AUDIT_SALT`, `REVALIDATE_SECRET`, `CLOUDINARY_API_SECRET`, `HIBP_USER_AGENT`

### Project-level security setup (manual, owner action)

- [ ] T038 Upgrade project `length-factory` to Blaze plan and enable Identity Platform. Configure:
  - **Password policy**: min length 8.
  - **Email enumeration protection**: on.
  - **reCAPTCHA Enterprise**: on sign-in and sign-up.
  - **Client sign-up**: disabled.

  Record the steps in `docs/security-setup.md`.
- [ ] T039 Register App Check providers in Firebase console and document them in `docs/security-setup.md`:
  - **Web**: reCAPTCHA Enterprise for the website and the factory web build.
  - **Android**: Play Integrity.
  - **Windows**: debug tokens for factory/office PCs, with a 90-day rotation note.
- [ ] T040 Replace unsigned Cloudinary upload (code done: `getUploadSignature`; console steps for the owner in `docs/security-setup.md`):
  - Delete preset `length_factory` in the Cloudinary console.
  - Implement callable `functions/src/callables/admin/getUploadSignature.ts`:
    - Admin only.
    - Input `purpose: "base" | "mask" | "combo" | "gallery" | "offer"` and optional `modelId`.
    - Signs `timestamp`, `folder`, `public_id` prefix.
    - Signature valid 10 minutes.

### Website foundation (industrial-luxury design system)

- [X] T041 Define design tokens in `site/src/app/globals.css` (Tailwind v4 `@theme`):
  - **Palette**:
    - Graphite surfaces: `#0B0D10`, `#12151A`, `#1A1E25`.
    - Metallic gradient stops: `#8A929C`, `#D9DEE3`.
    - Brand blue: `#1D4ED8` with a lighter tint `#3B82F6`.
    - Brand orange: `#F97316`.
  - **Text**: on dark surfaces, contrast ≥ 4.5:1.
  - **Shape**: radii 12/20/28.
  - **Glass**: `backdrop-blur` with a 1px hairline border at `rgba(255,255,255,.08)`.
  - **Motion durations**: 150/250/400/700 ms.
  - **Easing**: `cubic-bezier(.2,.8,.2,1)`.
- [X] T042 [P] Configure fonts in `site/src/app/layout.tsx` via `next/font/google`:
  - Headings: Cairo, 700/800.
  - Body: IBM Plex Sans Arabic, 400/500.

  Set `<html lang="ar" dir="rtl">` and use logical spacing utilities only (`ms-*` / `me-*` / `ps-*` / `pe-*`).
- [X] T043 [P] Build UI primitives in `site/src/components/ui/`, all keyboard accessible:
  - `Button` (primary metallic-blue, secondary glass, ghost).
  - `Card` (glass).
  - `Input`, `Select`.
  - `Badge`.
  - `Skeleton` (shimmer; disabled under reduced motion).
  - `Toast`.
  - `EmptyState`.
  - `ErrorState` (generic Arabic message + "حاول تاني").
  - `OfflineBanner`.
- [X] T044 [P] Build motion primitives in `site/src/components/motion/`:
  - `PageTransition` (View Transitions API with Motion fallback).
  - `Reveal` (stagger on enter viewport).
  - `CountUp` (number animation).
  - `useReducedMotionSafe()`: every primitive must no-op when `prefers-reduced-motion: reduce` (FR-053).
- [X] T045 Implement `site/src/lib/firebase.ts`:
  - Client SDK init with `browserLocalPersistence`.
  - App Check with `ReCaptchaEnterpriseProvider`.
  - Emulator wiring when `NEXT_PUBLIC_USE_EMULATORS=true`.
  - `callFn<TIn, TOut>(name, input)` maps `HttpsError.details.reason` to Arabic messages.
- [X] T046 [P] Implement `site/src/lib/firebase-admin.ts` (server-only Admin SDK for SSR catalog reads; guarded by `import "server-only"`)
- [X] T047 Implement security headers in `site/src/proxy.ts` (Next 16 renamed middleware → proxy) + `site/next.config.ts`:
  - **Decision (owner, 2026-12-10): hybrid CSP.** A per-request nonce on private pages only (`/login`, `/register`, `/reset-password`, `/cart`, `/orders`, `/account`), which must render dynamically (`await connection()`). Public pages (`/`, `/models`, `/offers`) keep a fixed CSP without a nonce and stay static. Logic in `site/src/lib/csp.ts`, tests in `site/src/lib/csp.test.ts`.
  - **CSP**: per-request nonce (`script-src 'self' 'nonce-…' https://www.gstatic.com https://www.google.com`), and `frame-ancestors 'none'`.
  - **HSTS**: `max-age=63072000; includeSubDomains; preload`.
  - **Other headers**:
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- [X] T048 [P] Implement Cloudinary image loader `site/src/lib/cloudinary.ts` (`f_auto,q_auto,w_{width}` URLs from `publicId`; cloud name `dytgdp642`) and register it in `site/next.config.ts`
- [X] T049 Build site shell `site/src/components/layout/`:
  - `Header`: logo, nav, cart icon with animated count badge, account menu.
  - `Footer`.
  - `MobileNav`: bottom sheet.
- [X] T050 [P] Implement `site/src/app/api/revalidate/route.ts` (POST, constant-time compare of `x-revalidate-secret` against `REVALIDATE_SECRET`, `revalidateTag` for each tag in body)

### Flutter foundation

- [X] T051 Implement `lib/core/services/functions_client.dart`:
  - Wraps `FirebaseFunctions.instanceFor(region: 'europe-west1')`.
  - Maps `FirebaseFunctionsException.details['reason']` to typed `Failure`s in `lib/core/errors/failures.dart`.
  - Registers in GetIt `lib/core/di/injection.dart`.
- [X] T052 [P] Initialize App Check in `lib/main.dart`: Play Integrity on Android, debug provider on Windows.
  - **Decision (owner, 2026-12-10): upgrade the Firebase Flutter packages** (firebase_core 5, firebase_auth 7, cloud_firestore 7, cloud_functions 7, firebase_app_check 0.5) for Windows App Check. Kotlin plugin upgraded to 2.3.20 to match. Each Windows PC reads its debug token from the `APP_CHECK_DEBUG_TOKEN` environment variable. Add `USE_EMULATORS` dart-define emulator wiring for Auth, Firestore and Functions.
- [X] T053 [P] Port pricing to Dart in `lib/features/catalog/domain/pricing.dart` and add `test/features/catalog/pricing_cases_test.dart` that loads `packages/shared/test/fixtures/pricing-cases.json` and asserts identical results (display-only; server is source of truth)
- [X] T054 [P] Update `lib/core/constants/app_constants.dart`:
  - New `FirestoreCollections`: `models`, `offers`, `carts`, `productionOrders`, `ledger`, `settings`, `stats`, `securityEvents`.
  - New `OrderStatus` values: `awaiting_approval`, `rejected`, `in_production`, `ready`, `delivered`, `cancelled`, with the legacy values kept for reading.
  - `minPasswordLength = 8`.
- [X] T055 Update `OrderEntity`/`OrderModel` in `lib/features/orders/domain/entities/order_entity.dart` and `lib/features/orders/data/models/order_model.dart` for the new schema:
  - Lines with thickness/colors/surcharges.
  - Cents fields.
  - `production` map, `estimatedDays`, `estimatedReadyDate`, `rejectionReason`, `cancelReason`.
  - Backward-compatible parsing of legacy orders (`legacy:true`, `double` prices).

**Checkpoint**: `packages/shared` tests والـ rules tests كلها خضرا، والـ emulators شغالة بالـ seed، والموقع بيفتح فاضي بالهوية البصرية الجديدة.

---

## Phase 3: User Story 1 - العميل يعمل حساب ويطلب موديل بالتخانة واللونين (Priority: P1) 🎯 MVP

**Goal**: العميل يسجل ويتصفح الموديلات ويختار التخانة واللونين، والصورة بتتلوّن. يضيف للسلة ويشوف الإجمالي ومدة التسليم ويأكد. والطلب يتسجل صح، سواء كان العميل موثّق أو بانتظار موافقة.

**Independent Test**: quickstart.md السيناريوهات 1 و 3 و 4 و 5 و 6 و 7.

### Tests for User Story 1 (money and security first) ⚠️

- [X] T056 [P] [US1] Write failing integration tests `functions/test/integration/registerCustomer.test.ts`:
  - **Weak password**: rejected with `WEAK_PASSWORD`.
  - **Breached password**: a mocked HIBP hit returns `BREACHED_PASSWORD`.
  - **Rate limit**: the 6th call per IP per hour returns `RATE_LIMITED`.
  - **Created doc**: `role:"customer"`, `verified:false`, `isActive:true`, `balanceCents:0`.
  - **Email already used**: the error is the generic `EMAIL_IN_USE_OR_INVALID`.
- [X] T057 [P] [US1] Write failing integration tests `functions/test/integration/placeOrder.test.ts`:
  - **Price source**: price is computed server-side, ignoring cart prices.
  - **Price change**: `PRICE_CHANGED` when `expectedTotalCents` differs.
  - **Unavailable option**: `OPTION_UNAVAILABLE` for an inactive thickness or color.
  - **Idempotency**: the same `idempotencyKey` returns the same order once.
  - **Verified customer**: `in_production`, plus `ledger order_charge`, `balanceCents` increased, `productionOrders` doc created, `openOrders`+1.
  - **Unverified customer**: `awaiting_approval`, with no ledger entry and no `productionOrders`.
  - **Order snapshot**: lines store thickness/colors/surcharges.
  - **Cart**: emptied after the order.
- [X] T058 [P] [US1] Write failing integration tests `functions/test/integration/approveRejectOrder.test.ts`:
  - **Non-admin caller**: rejected with `FORBIDDEN`.
  - **Approve**: the order moves to `in_production`, `order_charge` is posted, `productionOrders` is created, and the customer becomes `verified:true`.
  - **Reject**: requires a `reason` 3..300 chars, moves the order to `rejected`, and posts no ledger entry.
  - **Invalid transition**: approving a non-awaiting order returns `INVALID_TRANSITION`.

### Implementation for User Story 1: server

- [X] T059 [US1] Implement `functions/src/callables/customer/registerCustomer.ts` per contracts (Zod `RegisterInput`, HIBP k-anonymity range query on SHA-1 prefix, `admin.auth().createUser`, `users/{uid}` creation, rate limit 5/IP/hour, `register` security event); export from `functions/src/index.ts`
- [X] T060 [US1] Implement `functions/src/callables/customer/placeOrder.ts` per contracts/callable-functions.md steps 1–7, using `withIdempotency`, `@lf/shared` pricing/delivery, `postLedgerEntry` (verified only), `createProductionOrder`, `adjustOpenOrders(+1)`, order number counter in `counters/orders` (format `LF-{n}`), rate limit 10/uid/hour
- [X] T061 [US1] Implement `functions/src/callables/admin/approveOrder.ts` and `functions/src/callables/admin/rejectOrder.ts` per contracts (transactions; `customer_verified`, `order_approved`, `order_rejected` security events)

### Implementation for User Story 1: website

- [X] T062 [P] [US1] Build `site/src/app/(auth)/register/page.tsx`:
  - Form fields: name, phone, email, password with a strength meter.
  - Client-side Zod validation, then the `registerCustomer` callable, then `signInWithEmailAndPassword`.
  - Generic error messages.
  - Animated step transitions.
- [X] T063 [P] [US1] Build `site/src/app/(auth)/login/page.tsx` (email/password, reCAPTCHA Enterprise via App Check, generic "بيانات الدخول غير صحيحة", link to reset) and `site/src/app/(auth)/reset-password/page.tsx` (`sendPasswordResetEmail`, always shows the same success message)
- [X] T064 [US1] Implement auth context + guard `site/src/lib/session.tsx` (`onAuthStateChanged`, user doc subscription, redirect suspended users to `/login`) and protected-route redirect in `site/src/middleware.ts` with `next` param validated to internal paths only
- [X] T065 [P] [US1] Implement catalog data access `site/src/lib/catalog.ts` (server-side `getPublishedModels({type, q})`, `getModelBySlug(slug)` via Admin SDK with `unstable_cache` + tags `catalog`, `model:{slug}`; only `status=="published"` and active options)
- [X] T066 [P] [US1] Build `ModelPreview` in `site/src/components/model-preview/ModelPreview.tsx` per contracts/website-ui.md:
  - Base `<img>` with two tint layers using `mask-image` + `mix-blend-mode: multiply` + `transition: background-color 400ms`.
  - Motion pulse.
  - Crossfade 350ms to a `comboImages` photo when it exists.
  - Fallback swatch when `CSS.supports('mask-image')` is false.
  - Alt text: `"{اسم الموديل} — جسم {لون} وكماليات {لون}"`.
  - Reduced-motion: instant color change.
- [X] T067 [P] [US1] Build option pickers in `site/src/components/model-preview/`:
  - `ThicknessPicker`: segmented control with price per thickness.
  - `ColorPicker`: swatches with names, a `+15 ج` surcharge chip for premium colors, keyboard arrows, and `aria-pressed`.
  - `QuantityStepper`: 1..999.
- [X] T068 [US1] Build `site/src/app/(public)/models/[slug]/page.tsx`:
  - Layout: hero with studio-lit `ModelPreview`, thickness and color pickers, live price breakdown (FR-009a), note field, add-to-cart.
  - Data: ISR with `revalidate` tags.
  - Metadata: `generateMetadata` for SEO.
- [X] T069 [P] [US1] Build `site/src/app/(public)/models/page.tsx` (grid of model cards with `Reveal` stagger, search by name, filter by type — FR-011; empty and loading states)
- [X] T070 [P] [US1] Build home `site/src/app/(public)/page.tsx`:
  - Animated hero with metallic gradient sweep and the product rotating between colors.
  - Featured models.
  - Current delivery estimate from `publicConfig/delivery`.
  - CTA.
- [X] T071 [US1] Implement cart store `site/src/lib/cart.ts`:
  - Persistence: Firestore `carts/{uid}` sync, with a localStorage mirror for guests that is merged on login (FR-014).
  - Line identity: same `modelId`+`thicknessId`+`bodyColorId`+`accessoryColorId` merges quantity; any difference creates a new line (Acc. 1.7).
  - Limits: max 50 lines.
- [X] T072 [US1] Build add-to-cart animation in `site/src/components/cart/FlyToCart.tsx` (thumbnail flies to header cart icon, badge bounces; disabled under reduced motion)
- [X] T073 [US1] Build `site/src/app/(account)/cart/page.tsx`:
  - **Lines**: options, unit price breakdown, line total, editable quantity/note, remove.
  - **Totals**: subtotal, discount, total.
  - **Delivery**: estimated days and ready date.
  - **Changes since added**: stale items (hidden model or inactive option) are flagged and block confirm.
- [X] T074 [US1] Implement checkout flow in `site/src/components/cart/ConfirmOrder.tsx`:
  - Generates a `crypto.randomUUID()` idempotency key per attempt.
  - Disables the button while pending.
  - Calls `placeOrder` with `expectedTotalCents`.
  - On `PRICE_CHANGED`: shows the new totals and asks to re-confirm.
  - On success: shows an animated confirmation with order number and ready date. Unverified customers instead see "بانتظار موافقة المصنع".

### Implementation for User Story 1: admin app (approval)

- [X] T075 [US1] Add `approveOrder` / `rejectOrder` use cases in `lib/features/orders/domain/usecases/order_usecases.dart` and repository methods in `lib/features/orders/data/repositories/order_repository_impl.dart` calling `FunctionsClient`
  - ملحوظة التنفيذ: الـ use cases بتنادي `FunctionsClient` مباشرة (من غير المرور على `OrderRepository`)، لأن الموافقة والرفض عمليات سيرفر بس ومفيش قراءة أو كتابة Firestore من التطبيق فيها.
- [X] T076 [US1] Add "بانتظار الموافقة" section with count badge to `lib/features/orders/presentation/screens/admin_orders_screen.dart` and approve / reject-with-reason actions to `lib/features/orders/presentation/screens/order_details_screen.dart` (FR-029a)
- [X] T077 [US1] Render new order lines (model, thickness, body/accessory color swatches + names, surcharges, quantity, note) in `lib/features/orders/presentation/widgets/order_items_list.dart`

**Checkpoint**: العميل يقدر يسجل ويطلب. الطلب الموثّق بيدخل `productionOrders`، وطلب العميل الجديد بيستنى موافقة المدير من التطبيق.

---

## Phase 4: User Story 3 - العامل يتابع الإنتاج من شاشة التصنيع بالمراحل الثلاث (Priority: P1) 🎯 MVP

**Goal**: شاشة تصنيع واحدة على الويب وويندوز وأندرويد. الطلبات بالدور، والأقدم الأول، ومن غير أسعار. فيه ثلاثة أزرار بالترتيب، وتراجع خلال 5 دقايق.

**Independent Test**: quickstart.md السيناريوهات 8 و 9 و 10 و 11.

### Tests for User Story 3 ⚠️

- [X] T078 [P] [US3] Write failing integration tests `functions/test/integration/productionSteps.test.ts`:
  - **Step order**: `weld` before `cut` and `paint` before `weld` each return `STEP_OUT_OF_ORDER`.
  - **Duplicate step**: idempotent, and the first worker is kept.
  - **Audit fields**: `cutBy`/`cutAt` are recorded.
  - **Paint**: the order becomes `ready` with `readyAt` set, `productionOrders` is removed, and `openOrders`−1.
  - **Undo window**: undo works within 5 min and returns `UNDO_WINDOW_EXPIRED` after.
  - **Undo permission**: allowed for the recording worker or an admin only; anyone else gets `FORBIDDEN`.
  - **Undo of paint**: restores `productionOrders` and `in_production`.

### Implementation for User Story 3

- [X] T079 [US3] Implement `functions/src/callables/worker/advanceProductionStep.ts` per contracts (role worker or admin, transaction updating `orders.production` + `productionOrders.production/stage/lastStep`)
- [X] T080 [US3] Implement `functions/src/callables/worker/undoProductionStep.ts` and `functions/src/callables/worker/setWorkerNote.ts` (`note` ≤ 500) per contracts
- [X] T081 [P] [US3] Create production feature domain in `lib/features/production/domain/` (`ProductionOrderEntity`, `ProductionStep` enum, repository contract, use cases `watchQueue`, `advanceStep`, `undoStep`, `setNote`)
- [X] T082 [US3] Create production data layer `lib/features/production/data/` (Firestore stream on `productionOrders` ordered by `queuedAt` ASC — reads only this collection; callables via `FunctionsClient`)
- [X] T083 [US3] Build `ProductionQueueCubit` in `lib/features/production/presentation/cubit/production_queue_cubit.dart` (live queue, per-order pending step, undo countdown 5 min, connection state)
- [X] T084 [US3] Build `lib/features/production/presentation/screens/production_screen.dart`, large-touch, works at 360px to 1920px wide. Each order card shows:
  - Customer name, order number, date.
  - Lines with model, thickness, body/accessory color swatch + name, quantity, notes.
  - Three sequential buttons "تم التقطيع" / "تم اللحام" / "تم الرش": done = checked with time + worker name; next = highlighted; later = disabled.
  - "تراجع" snackbar for 5 min after a step.
  - An offline banner that disables the buttons.
- [X] T085 [US3] Replace `lib/features/orders/presentation/screens/worker_queue_screen.dart` usage in `lib/features/shell/presentation/worker_shell.dart` with `ProductionScreen`; keep printable work order without prices
- [X] T086 [US3] Create factory entrypoint `lib/main_factory.dart` (Firebase init, App Check, login screen, routes only to `ProductionScreen` for `worker`/`admin`; any other role → signed out with message)
  - ملحوظة التنفيذ: كود التشغيل المشترك اتنقل لـ `lib/bootstrap.dart`. ومع `USE_EMULATORS` التطبيق بيستخدم مشروع `demo-length-factory`، زي الـ emulators والـ seed. وعشان ده يشتغل على أندرويد، اتشال `FirebaseInitProvider` من `AndroidManifest.xml`، فـ Firebase بيبدأ من Dart بس.
- [X] T087 [US3] Add Firebase Hosting deploy for factory web: `flutter build web -t lib/main_factory.dart --release` to `build/web`, `firebase target:apply hosting factory <site-id>`, npm script `deploy:factory` in root `package.json`
  - **Decision (owner, 2026-12-10): أ.** موقع Next.js اتنقل من `web/` لـ `site/`، لأن Flutter بيبني نسخة الويب من `web/` بس. `deploy:factory` بقى `scripts/deploy-factory.mjs`، وده بيرفض يكمل من غير `RECAPTCHA_SITE_KEY`. خطوات صاحب المشروع (site الـ Hosting، و`target:apply`، وRoot directory بتاع App Hosting) في docs/security-setup.md.

**Checkpoint**: طلب عميل موثّق بيظهر عند العامل خلال 5 ثواني على الويب وويندوز وأندرويد، من غير أي سعر في الـ network. والمراحل الثلاث شغالة بالترتيب.

---

## Phase 5: User Story 2 - الموقع يفتكر العميل ويعرض طلباته وكشف حسابه (Priority: P1) 🎯 MVP

**Goal**: العميل يفضل مسجّل دخول 30 يوم من آخر استخدام، ويشوف طلباته بمراحلها لحظياً، وكشف حسابه للقراءة بس. والمدير يسجل الدفعات.

**Independent Test**: quickstart.md السيناريوهات 2 و 12 و 13، ومعاهم Acceptance 2.1 لـ 2.6.

### Tests for User Story 2 ⚠️

- [X] T088 [P] [US2] Write failing integration tests `functions/test/integration/recordPayment.test.ts`:
  - **Non-admin caller**: `FORBIDDEN`.
  - **Amount**: must be > 0.
  - **Effect**: posts `ledger payment` with a negative amount, updates `balanceCents`, `totalPaidCents` and `balanceAfterCents`, and logs `payment_recorded`.
  - **Idempotency**: same key returns the same result once.
- [X] T089 [P] [US2] Write failing tests `functions/test/integration/sessions.test.ts` (`expireInactiveSessions` revokes tokens only when `lastSeenAt` older than 30 days; `signOutEverywhere` revokes and logs `sign_out_everywhere`)

### Implementation for User Story 2

- [X] T090 [US2] Implement `functions/src/callables/admin/recordPayment.ts` per contracts using `postLedgerEntry` and `withIdempotency`
- [X] T091 [P] [US2] Implement `functions/src/callables/customer/signOutEverywhere.ts` and scheduled `functions/src/scheduled/expireInactiveSessions.ts` (daily 03:00 `Africa/Cairo`)
- [X] T092 [US2] Implement session heartbeat in `site/src/lib/session.tsx`:
  - Writes `sessions/{uid}.lastSeenAt = serverTimestamp()` at most once per 24h.
  - On load, signs out if `lastSeenAt` is older than 30 days (FR-003).
  - Adds "خروج" (this device) and "خروج من كل الأجهزة" actions (FR-004).
- [X] T093 [P] [US2] Build `site/src/app/(account)/orders/page.tsx` (live `onSnapshot` on own orders, status filter chips, status badge with customer label from `@lf/shared/status`, animated badge shimmer on change)
  - Built at `site/src/app/(site)/(private)/orders/` (the private route group that gets the per-request CSP nonce, T047), not `(account)`. Data and timeline logic in `site/src/lib/orders.ts` (tested).
- [X] T094 [US2] Build `site/src/app/(account)/orders/[id]/page.tsx`:
  - **Lines**: chosen options with a color preview thumbnail.
  - **Totals**: total and delivery estimate.
  - **Timeline**: animated over `awaiting_approval → مستلم → في اللحام → في الرش → جاهز → اتسلم`, with timestamps. It updates live (FR-041).
  - **Rejected/cancelled**: shows the reason.
- [X] T095 [US2] Build `site/src/app/(account)/account/page.tsx`:
  - Built at `site/src/app/(site)/(private)/account/`. History from `ledger` (`site/src/lib/ledger.ts`), newest first, 15 per page.
  - **Statement**: read-only `totalChargedCents` / `totalPaidCents` / `balanceCents` with `CountUp`.
  - **Settled state**: a "الحساب خالص" celebration state when `balanceCents <= 0`.
  - **Ledger history**: paginated, newest first.
  - **Profile**: editable `name` and `phone` only.
  - **Sign out**: sign-out buttons.
  - **Updates**: live within 5s (FR-024).
- [X] T096 [US2] Switch admin payment recording to the callable: update `lib/features/accounts/presentation/widgets/record_payment_sheet.dart` and `lib/features/accounts/data/repositories/accounts_repository_impl.dart` to call `recordPayment` (amount in cents, note ≤ 300, idempotency key) instead of the client transaction
  - Also needed so the switch works: `UserModel` reads `balanceCents` (falls back to legacy `balance`), and the payments list reads `ledger` entries of type `payment` instead of the legacy `payments` collection. One idempotency key per open payment sheet.

**Checkpoint**: MVP كامل. العميل يطلب ويتابع ويشوف حسابه، والعامل يصنّع، والمدير يوافق ويسجل دفعات.

---

## Phase 6: User Story 5 - المدير يدير الكتالوج (Priority: P2)

**Goal**: المدير يضيف ويعدّل ويخفي الموديلات من التطبيق: تخانات بأسعار، وألوان بزيادات، وماسكات، وصور تركيبات. وأي تعديل يظهر في الموقع على طول.

**Independent Test**: Acceptance 5.1 لـ 5.7. نضيف موديل بثلاث تخانات وأربع ألوان، ونتأكد إنه ظهر في الموقع. وتعديل السعر يتطبق على الطلبات الجديدة بس.

- [X] T097 [P] [US5] Write failing tests `functions/test/integration/onModelWrite.test.ts` (price change on any thickness `priceCents` or color `surchargeCents` logs `price_change` with old/new; revalidate called with `catalog` + `model:{slug}`)
- [X] T098 [US5] Implement trigger `functions/src/triggers/onModelWrite.ts` (diff prices → `price_change` event; POST to website `/api/revalidate` with `REVALIDATE_SECRET`)
- [X] T099 [P] [US5] Create catalog feature domain + data in `lib/features/catalog/domain/` and `lib/features/catalog/data/`:
  - Entities: `ModelEntity`, `ThicknessOption`, `ColorOption`, `ImageRef`.
  - Repository with use cases: `watchModels`, `saveModel`, `setModelStatus`.
- [X] T100 [US5] Implement signed Cloudinary upload in `lib/core/services/image_upload_service.dart`:
  - Gets a signature from `getUploadSignature`.
  - Uploads through the existing Dio client.
  - Validates that the base image and both masks have identical width/height before saving.
- [X] T101 [US5] Build `lib/features/catalog/presentation/screens/admin_models_screen.dart` (list with status filter draft/published/hidden, search) and `model_editor_screen.dart`. The editor has sections for:
  - **Basics**: name 2..80, type, description ≤ 2000, slug (unique).
  - **Thicknesses**: label, mm, price, active.
  - **Body colors**: name, hex picker, surcharge, active.
  - **Accessory colors**: same fields as body colors.
  - **Images**: base image, body mask, accessory mask, gallery ≤ 8.
  - **Combo images**: grid of body×accessory combinations with optional photo upload.
  - **Live recolor preview**: same multiply technique as the website.
  - **Mask guide**: tips on identical size and transparent background.
- [X] T102 [US5] Enforce editor rules in `ModelEditorCubit` `lib/features/catalog/presentation/cubit/model_editor_cubit.dart`:
  - **Required**: at least 1 thickness, 1 body color and 1 accessory color.
  - **Uniqueness**: option ids are unique.
  - **No deletes**: options in use are deactivated (`isActive=false`), never deleted.
  - **Publish gate**: publishing is blocked until required images exist.
- [X] T103 [US5] Add "الكتالوج" tab to `lib/features/shell/presentation/admin_shell.dart` and mark legacy `products` screens read-only in `lib/features/products/presentation/screens/admin_products_screen.dart`
  - Done notes (Phase 6): the catalog tab replaced the المنتجات tab; the legacy products open read-only from the catalog app bar ("المنتجات القديمة"). Editor saves the whole doc (rules need the full shape); drafts store empty ImageRefs. Website `/api/revalidate` now calls `revalidateTag(tag, { expire: 0 })` so the next visitor sees a changed price at once (`'max'` served one stale page). Function param `SITE_URL` goes in `functions/.env.<project>` for deploys. T020's model-upload script is no longer needed: images upload from the editor.

**Checkpoint**: المدير يقدر يضيف موديل كامل من التطبيق، ويظهر في الموقع في أقل من دقيقة. من النقطة دي سكريبت T020 مش محتاجينه تاني.

---

## Phase 7: User Story 6 - المدير يدير العملاء وديونهم ومدفوعاتهم (Priority: P2)

**Goal**: سجل كل العملاء ومجموع الديون، والتسويات بسبب مكتوب، والتوثيق، والإيقاف.

**Independent Test**: Acceptance 6.1 لـ 6.5، و quickstart.md السيناريو 13.

- [X] T104 [P] [US6] Write failing integration tests `functions/test/integration/customerAdmin.test.ts`:
  - **`adjustBalance`**: `reason` 3..300 is required, `amountCents` ≠ 0, writes a ledger `adjustment`, and never deletes prior entries.
  - **`setCustomerActive(false)`**: disables the Auth user, revokes tokens, and logs `customer_suspended`.
  - **`setCustomerVerified`**: toggles verification.
  - **`beforeUserSignedIn`**: blocks inactive users.
- [X] T105 [US6] Implement `functions/src/callables/admin/adjustBalance.ts`, `setCustomerActive.ts`, `setCustomerVerified.ts` per contracts
- [X] T106 [US6] Implement Identity Platform blocking function `functions/src/triggers/beforeUserSignedIn.ts` (reject `isActive==false`, log `login_success`) and log sink handler `functions/src/triggers/onAuthFailure.ts` (`login_failure` with `ipHash`)
- [X] T107 [US6] Update `lib/features/accounts/presentation/screens/customers_screen.dart`:
  - Header shows customer count and total debt (sum of positive `balanceCents`).
  - Per-row balance, with verified and suspended badges.
  - Filters: has debt, unverified, suspended.
- [X] T108 [US6] Update `lib/features/accounts/presentation/screens/customer_details_screen.dart`:
  - Ledger history from `ledger` (type, amount, `balanceAfterCents`, actor, reason).
  - "تسوية" sheet with a required reason.
  - Verify toggle.
  - Suspend/reactivate with confirmation, all through callables.
  - Done notes (Phase 7): the details screen's المدفوعات tab became "سجل الحساب" (the full ledger). Staff (de)activation still writes the profile directly; customers go through `setCustomerActive`. The blocking function only registers when the Auth emulator starts (restart the emulators after adding it). `onAuthFailure` needs the Pub/Sub topic + log sink in production (docs/security-setup.md §2.8); the emulator skips it. Site login maps the blocker's refusal (`auth/internal-error` + `ACCOUNT_SUSPENDED`) to the suspended message.

**Checkpoint**: كل حركة على حساب العميل متسجلة ومش بتتمسح، والعميل مايقدرش يغيّر رصيده بأي طريقة.

---

## Phase 8: User Story 4 - المدير يستقبل الطلب ويبعته واتساب أو يطبعه (Priority: P2)

**Goal**: قايمة طلبات بفلاتر كاملة، وإلغاء بيرجّع كل حاجة، وإرسال الطلب واتساب بنسختين، وطباعة فاتورة وأمر شغل.

**Independent Test**: quickstart.md السيناريو 14، ومعاه Acceptance 4.1 لـ 4.5.

- [X] T109 [P] [US4] Write failing integration tests `functions/test/integration/cancelAndDeliver.test.ts`:
  ✅ `functions/test/integration/cancelAndDeliver.test.ts` (8 tests): cancel before/after the charge, from `ready`, twice, admin-only, reason required, and `markDelivered` only from `ready`.
  - **Cancel after charge**: posts `order_reversal` and the balance returns.
  - **Production copy**: `productionOrders` is removed and `openOrders`−1.
  - **Cancel before charge**: cancelling an `awaiting_approval` order posts no ledger entry.
  - **Deliver**: `markDelivered` requires `ready`.
- [X] T110 [US4] Implement `functions/src/callables/admin/cancelOrder.ts` and `markDelivered.ts` per contracts
  ✅ `cancelOrder.ts` (reversal entry + removes the factory copy + `openOrders`−1 when in production + `order_cancelled` event; fields `cancelReason/cancelledBy/cancelledFrom`) and `markDelivered.ts` (`deliveredAt/deliveredBy`). `postLedgerEntry`: `order_reversal` lowers `totalChargedCents` (not a payment). App: `CancelOrderUseCase`/`MarkDeliveredUseCase`; the cubit has no direct writes left.
- [X] T111 [US4] Add filters to `lib/features/orders/presentation/screens/admin_orders_screen.dart` (status incl. awaiting_approval, customer, date range, production stage) with counts and a "جديد" badge for orders created since last view
  ✅ Status (with counts that follow the other filters) + search by customer/phone/number + date range + production stage (under في التصنيع) + a "جديد" badge (last visit kept in `OrdersSeenStore`/shared_preferences; the tab badge = new + awaiting approval). Test `orders_filters_test.dart`.
- [X] T112 [P] [US4] Implement WhatsApp message builder `lib/features/orders/domain/whatsapp_message.dart` exactly per the template in contracts/website-ui.md (with and without prices) plus unit test `test/features/orders/whatsapp_message_test.dart`
  ✅ `whatsapp_message.dart` + 4 tests (exact template, no-price copy = the same without 💰 lines, bundles, link encoding).
- [X] T113 [US4] Add "واتساب" action with price/no-price choice to `lib/features/orders/presentation/screens/order_details_screen.dart`, launching `https://wa.me/?text=` with `Uri.encodeComponent` via `url_launcher`
  ✅ A واتساب button → sheet بالأسعار/من غير أسعار → `launchUrl(wa.me/?text=…)`.
- [X] T114 [US4] Extend `lib/features/orders/data/services/invoice_pdf_service.dart` with a "أمر شغل" template (no prices, large color swatches + names) next to the priced invoice, and expose both in order details
  ✅ `OrderDocument.invoice/workOrder`: the أمر شغل has no prices, 26pt swatches + color names, bundles expanded into models, and a step checklist. طباعة/مشاركة let you pick.
- [X] T115 [P] [US4] Update `lib/features/dashboard/` stats for cents fields, awaiting-approval count, open production orders and an over-capacity warning from `stats/production.overCapacity`
  ✅ Sales in cents (charged statuses only), بانتظار الموافقة, في المصنع دلوقتي from `stats/production.openOrders`, جاهز للتسليم, and a red banner when `overCapacity`. Test added to `dashboard_stats_test.dart`.

**Checkpoint**: المدير يقدر يبعت أي طلب واتساب أو يطبعه في أقل من 3 دوسات (SC-008).

---

## Phase 9: User Story 7 - المدير يعمل عروض وباكدجات تظهر في الموقع (Priority: P3)

**Goal**: خصومات وباكدجات ليها مدة، بتظهر في الموقع بشكل مميز، وبتختفي لوحدها لما تنتهي.

**Independent Test**: quickstart.md السيناريو 15، ومعاه Acceptance 7.1 لـ 7.4.

- [X] T116 [P] [US7] Extend `functions/test/integration/placeOrder.test.ts` with offer cases:
  - **Expired offer**: returns `OFFER_EXPIRED`.
  - **Bundle selections**: validated per model.
  - **Bundle surcharges**: added on top of the bundle price when `allowSurcharges`.
  - **ملاحظة التنفيذ**: 7 حالات في `describe('placeOrder: offers')`: باكدج منتهي/مش شغال/لسه مابدأش ← `OFFER_EXPIRED` من غير ما يتكتب حاجة والسلة تفضل زي ما هي؛ خصم منتهي ← `PRICE_CHANGED` بالإجمالي العادي؛ التحقق من اختيارات الباكدج (`INVALID_INPUT` / `OPTION_UNAVAILABLE`)؛ زيادة الألوان المميزة مع `allowSurcharges` ومن غيرها؛ وأكبر خصم هو اللي بيكسب. الملف كله 18 اختبار ناجح.
- [X] T117 [US7] Implement trigger `functions/src/triggers/onOfferWrite.ts` and scheduled `functions/src/scheduled/expireOffers.ts` (hourly revalidate tag `offers`)
  - **ملاحظة التنفيذ**: `onOfferWrite` بيتحقق من العرض بـ `OfferDocSchema`، ولو عرض شغال طلع غلط بيطفيه ويكتب `invalidReason` (وبيمسحه أول ما يتصلح)، وبيسجل حدث `offer_change` جديد في `securityEvents` ويعمل revalidate لتاج `offers`. الكتابات اللي بتغير حقول الحفظ بس بيتجاهلها. `expireOffers` بيشتغل كل ساعة بتوقيت القاهرة، وبيعمل revalidate لو فيه عرض بدأ أو خلص في الساعة اللي فاتت (+5 دقايق احتياطي). اختبار `offers.test.ts` (6) بيستخدم id مختلف لكل حالة، عشان الـ trigger الحقيقي في الـ emulator مايبوظش النتيجة.
- [X] T118 [US7] Create offers feature in `lib/features/offers/` (domain, data, `offers_screen.dart`, `offer_editor_screen.dart`):
  - **Discount**: kind percent 1..90 or amount, applied to selected models.
  - **Bundle**: 2..10 items with quantities, bundle price, `allowSurcharges`.
  - **Dates**: `startsAt < endsAt`.
  - **Extras**: image and active toggle.

  Add an "العروض" tab to `admin_shell.dart`.
  - **ملاحظة التنفيذ**: تاب "العروض" بقى رقم 2 في `admin_shell.dart`، والتابات اللي بعده اتزحزحت (الطلبات 3، العملاء 4). القائمة بفلتر (شغال/مجدول/خلص/متوقف)، وسويتش تفعيل، وحذف، وعدّ تنازلي، وتحذير لو السيرفر طفّى العرض. المحرر بيعرض أخطاء `OfferRules` بالعربي قبل الحفظ، ويعرض تلميح "القطع لوحدها من كذا" جنب سعر الباكدج. الصورة بتترفع بـ `SignedImageUploader` (`UploadPurpose.offer`). التعديل بيستخدم `update`، فـ`createdAt` بيفضل زي ما هو. 5 اختبارات لـ `OfferRules`.
- [X] T119 [US7] Build `site/src/app/(public)/offers/page.tsx` and show offers on home and model pages:
  - Old price struck through next to the new price, with countdown to `endsAt`.
  - Bundle card opens a selector for thickness/colors per included model, then adds one bundle line to the cart.
  - Cart shows a notice when an offer expired and reverts to normal price.
  - **ملاحظة التنفيذ**: الصفحة في `site/src/app/(site)/offers/page.tsx`، لأن مجموعة المسارات الموجودة اسمها `(site)` ومفيش `(public)`. المنطق الصافي في `lib/offers-logic.ts` (6 اختبارات). المكونات في `components/offers/`:
    - `Countdown`.
    - `OfferCards`: كروت الخصم والباكدج، و`OffersGrid` معاه قسم "قريبًا".
    - `BundleSelector`: dialog فيه التخانة واللونين لكل موديل مع المعاينة، وسعر لايف من `priceCartLine`، والكمية والملاحظة، وبيضيف سطر باكدج واحد للسلة.

    الكروت بتظهر وتختفي بساعة المتصفح (`useNowSecond`)، فالعرض بيختفي في ثانيته حتى لو الصفحة متخزنة. الصفحات بتتحدث كل 5 دقايق وبتاج `offers`. كروت الموديلات في الرئيسية والكتالوج بتعرض السعر القديم مشطوب. صفحة الموديل بتعرض الإجمالي القديم مشطوب، وعدّ تنازلي لنهاية العرض، وروابط للباكدجات اللي فيها الموديل. السلة بتعيد التسعير لحظة ما عرض يبدأ أو يخلص، وبتعرض تنبيه "عرض X خلص" لو خصم خلص في آخر 7 أيام على موديل في السلة.

**Checkpoint**: العرض بيظهر ويختفي في وقته، والسعر بيتطبق صح على السيرفر.

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: اختبارات الواجهة، والأداء، والأمان، والترحيل، والإطلاق

- [X] T120 [P] Write Playwright e2e `site/tests/e2e/order-flow.spec.ts` covering quickstart.md scenarios 1–7 and 15–16 against emulators
  - **ملاحظة التنفيذ**: `site/playwright.config.ts` و `tests/e2e/order-flow.spec.ts`. السيناريوهات 1–7 و 15–16 بعميل جديد كل مرة: كلمة سر ضعيفة، والجلسة بعد قفل المتصفح، وتلوين الجسم بس، و2 مم + نحاسي = 620، وسطرين لنفس الموديل، وطلب بانتظار الموافقة، والموافقة خلال 5 ثواني، وعرض بيظهر ويختفي وتنبيه السلة، وتقليل الحركة. `global-setup.ts` بيوقف برسالة واضحة لو الـ emulators مش شغالة، و `emulator.ts` بيرفض أي مشروع مش `demo-`. الأمر: `npm run test:e2e -w site`.
- [X] T121 Retire customer screens in the Flutter app after website launch:
  - Remove the customer branch from `lib/core/routing/app_router.dart` and `lib/features/shell/presentation/customer_shell.dart`.
  - Show customers a "اطلب من الموقع" screen with the website link.
  - Delete `lib/features/cart/` and the unused storefront/checkout screens.
  - **ملاحظة التنفيذ**: العميل في التطبيق بيشوف `order_on_website_screen.dart` بس: ترحيب، وزرار "اطلب من الموقع" (`--dart-define=SITE_URL`، وفي الـ emulator بيبقى `10.0.2.2:3000`)، وتسجيل خروج. اتمسحوا `lib/features/cart/` و `customer_shell.dart` و `storefront_screen` و `product_details_screen` و `checkout_screen` و `checkout_cubit` و `customer_orders_screen` و `PlaceOrderUseCase` واختباراتهم. ميزة `products` القديمة لسه موجودة، لأن الكتالوج (عرض للقراءة بس) والداشبورد بيستخدموها. اختبار `test/features/shell/order_on_website_screen_test.dart` (3).
- [X] T122 [P] Flutter widget tests `test/features/production/production_screen_test.dart` (no price text rendered, buttons sequential, offline disables) and `test/features/catalog/model_editor_test.dart`
  - **ملاحظة التنفيذ**: `production_screen_test.dart` (3) بيختبر الشاشة كلها بالـ cubit الحقيقي: مفيش نص فيه سعر، وبيدوّر على `ج.م` و "سعر" و `EGP` في كل نص؛ و"تم التقطيع" بس اللي بيتداس الأول؛ ومن غير نت فيه بانر والأزرار مقفولة. `model_editor_test.dart` (4): موديل جديد، والحفظ وهو فاضي بيعرض المشاكل ومابيكتبش، وإضافة تخانة، وتعديل موديل موجود.
- [X] T123 [P] Accessibility pass on the website: keyboard navigation, focus rings, color contrast ≥ 4.5:1 on graphite, alt text, `aria-live` for price/status updates, and Lighthouse Accessibility ≥ 95 (FR-054). Use audit-suite `audit-as-a11y-eng` if installed.
  - **ملاحظة التنفيذ**: `tests/e2e/a11y.spec.ts` بيشغّل axe بقواعد WCAG 2.1 AA (ومنها التباين ≥ 4.5:1، والـ labels، والـ alt، والـ landmarks) على 6 صفحات، كلها من غير ولا مشكلة. وفيه كمان اختبار بالكيبورد بس: focus ring ظاهر، واختيار لون، وإضافة للسلة. Lighthouse Accessibility 100 في الـ 5 صفحات، بعد ما اتصلح ترتيب العناوين في `/models` و `/offers` (h2 مخفي قبل الكروت). السعر والـ toasts كان عليهم `aria-live` من قبل.
- [ ] T124 [P] Performance pass: Lighthouse CI config `site/lighthouserc.json`:
  - **Targets**: LCP < 2.5s on Slow 4G (SC-003); Performance ≥ 90.
  - **Images**: preload hero image, Cloudinary sizes.
  - **Animation**: no layout-shifting animations; 60fps check on the recolor (SC-002).
  - **ملاحظة التنفيذ**: `site/lighthouserc.json` (موبايل Slow 4G، والشروط Performance ≥ 90 و LCP < 2.5s و CLS < 0.1 و Accessibility ≥ 95)، والأمر `npm run lighthouse -w site`. التحسينات:
    - Firebase بقى بيتحمّل بعد ما الصفحة تظهر (`lib/firebase-lazy.ts`).
    - اتشال `models/loading.tsx`: الـ Suspense بتاعه كان بيخلي الكروت تظهر بعد الـ skeleton بـ reveal متأخر جوه View Transition، فالـ LCP كان 3.6–3.8 ثانية. الداتا جاية من الكاش، فالصفحة مش محتاجاه.
    - خط Cairo (للعناوين بس) مابقاش بيتعمله preload، عشان مايسبقش صورة المنتج على النت البطيء.
    - أول كارتين في `/offers` صورهم بقت `priority`.

    النتيجة على الـ production build بإبطاء CPU 4× (مرتين): **LCP بين 0.8 و 1.0 ثانية في الـ 5 صفحات**، و CLS بين 0 و 0.03، و Accessibility 100. الـ Performance بين 76 و 85، والسبب الباقي TBT (من 600 لـ 1100ms) وده شغل الـ JS وقت الـ hydration على جهاز مشغول. **مفتوحة لحد القياس النهائي على الموقع المنشور بـ PageSpeed Insights** (`docs/deploy.md`، جزء 8).
- [X] T125 Run `/security-review` on the full diff and fix all confirmed findings (SC-006); verify headers grade A+ on securityheaders.com; `npm audit --omit=dev` with no high/critical
  - **ملاحظة التنفيذ**: مفيش git فمفيش diff، فالمراجعة اتعملت على الكود نفسه:
    - مفيش `dangerouslySetInnerHTML` ولا `eval`.
    - المتغيرات العامة كلها مش سرية.
    - كل الـ callables بتعدّي على `secureCallable` (App Check، و zod strict، والدور، و rate limit).
    - الـ rules مابتسمحش بأي كتابة من الأجهزة على الطلبات أو الكشف أو الأرصدة.
    - `/api/revalidate` بيقارن السر في وقت ثابت.
    - `safeNextPath` بيمنع الـ open redirect.
    - توقيع Cloudinary محصور في فولدر واحد.

    مفيش مشاكل مؤكدة. `npm audit --omit=dev` طلع 0 ثغرات. الـ headers على الـ production build موجودة كلها (HSTS preload، و CSP، و X-Frame-Options، و nosniff، و Referrer-Policy، و Permissions-Policy، و COOP)، وعناوين `localhost` في CSP بتتضاف في بيئة الـ emulator بس. الصفحات الثابتة فيها `'unsafe-inline'` عن قصد (موضّح في `docs/security-setup.md`). درجة securityheaders.com بتتقاس بعد النشر.
- [ ] T126 Run migration on production: `migrate-v2.ts --dry-run`, owner reviews `migration-report.json`, then real run; deploy rules + indexes + functions in order (`firebase deploy --only firestore:indexes`, then `functions`, then `firestore:rules`)
  - **ملاحظة التنفيذ**: خطوة يعملها صاحب المشروع على الإنتاج. الخطوات بالترتيب في `docs/deploy.md` (1 لـ 4): نسخة احتياطية، و dry run، ومراجعة التقرير، والترحيل (و `--reconcile` لو فيه فروق)، وبعدين indexes ثم functions ثم rules.
- [ ] T127 Deploy website to Firebase App Hosting from `main`, connect custom domain, and deploy factory web (`npm run deploy:factory`)
  - **ملاحظة التنفيذ**: خطوة يعملها صاحب المشروع. الخطوات في `docs/deploy.md` (5 لـ 7): App Hosting من `main` والأسرار، والدومين (Authorized domains و reCAPTCHA و `SITE_URL`)، و `npm run deploy:factory`، وبناء تطبيق المدير بـ `SITE_URL`. وكمان طريقة الرجوع.
- [X] T128 [P] Update `README.md` (new architecture: web + functions + shared, roles, setup steps, emulator quickstart) and `docs/security-setup.md`
  - **ملاحظة التنفيذ**: `README.md` اتكتب من جديد: المكونات التلاتة، والأدوار، والـ stack، ورسمة المعمارية، وتقسيم الريبو، والتشغيل على الـ emulators، وكل أوامر الاختبار. الهيدر والصور والمؤلف زي ما هم. اتعمل `docs/deploy.md`، واتضاف لـ `docs/security-setup.md` جزء "بعد ما تخلّص الخطوات دي".
- [X] T129 Run every scenario in quickstart.md end-to-end and tick them off
  - **ملاحظة التنفيذ**: السيناريوهات كلها بتتختبر آلياً على الـ emulators:
    - 1–7 و 15–16 في `order-flow.spec.ts`.
    - 8–13 في `factory-accounts.spec.ts`، بنفس الـ callables والـ rules اللي بتستخدمها شاشة المصنع والتطبيق: مفيش أي حقل فلوس في `productionOrders`، والعامل مايقدرش يقرا `orders` (403)، و `STEP_OUT_OF_ORDER`، والتراجع، و"جاهز" والخروج من الطابور، والدفعة في الكشف خلال 5 ثواني، والعميل لو كتب رصيده بيترفض (403).
    - 14 (قالب الواتساب) في `whatsapp_message_test.dart`، واتجرّب على الإيموليتر في المرحلة 8.

    الـ 22 اختبار e2e ناجحين.

---

## Phase 11: التشغيل على الخطة المجانية (Spark)

**Purpose**: نفس المزايا ونفس الحماية من غير Cloud Functions ولا App Hosting، فالتكلفة صفر. التعديلات في [spec.md](./spec.md) (تعديل 2026-12-12)، والمعمارية في [plan.md](./plan.md) (تحديث 2026-12-12)، والقرارات في research R15–R18.

**القرارات**: Cloudflare Pages للموقع، وموافقة تلقائية من تطبيق المدير للعملاء الموثّقين، والجلسة 30 يوم من آخر دخول، و Cloudflare Worker لتوقيع الصور.

**Independent Test**: الـ rules tests بتثبت إن العميل والعامل مايقدروش يكتبوا أي سعر أو رصيد، والـ e2e بتمشي كل سيناريوهات الـ quickstart على الـ emulators من غير Functions emulator.

### التصميم والحساب المشترك

- [X] T130 Write `contracts/client-writes.md` (replaces `contracts/callable-functions.md`, which gets a "superseded" note): for each former callable, who writes, which documents are in the one batched write, and what the rules check. Update the role matrix in `contracts/firestore-access.md` to match.
  - **ملاحظة التنفيذ**: `contracts/client-writes.md` اتكتب (كل callable قديمة: مين بيكتب، والمستندات اللي في الـ batch، واللي الـ rules بتتأكد منه)، و `callable-functions.md` عليه ملاحظة إنه اتلغى.
- [X] T131 [P] Shared pricing cases `fixtures/pricing-cases.json` (thickness prices, colour surcharges, discount and bundle offers, rounding, expired offers) run by Vitest against `packages/shared/src/pricing.ts` in `packages/shared/test/pricing-cases.test.ts`.
  - **ملاحظة التنفيذ**: الحالات في `packages/shared/test/fixtures/pricing-cases.json` (مش `fixtures/` في الجذر)، وبيشغّلها `packages/shared/test/pricing.test.ts`.
- [X] T132 [P] Complete `lib/features/catalog/domain/pricing.dart` (offers, bundles, line and order totals in cents) and run the same `fixtures/pricing-cases.json` in `test/features/catalog/pricing_cases_test.dart`.
  - **ملاحظة التنفيذ**: `test/features/catalog/pricing_cases_test.dart` بيقرا نفس ملف الحالات، والنسخة Dart مطابقة للـ TS.

### الـ Rules (الاختبارات الأول)

- [X] T133 Rules tests in `functions/test/rules/` → moved to `tests/rules/` (Vitest + `@firebase/rules-unit-testing`), one block per write in T130:
  - customer sign-up creates only `users/{uid}` with role `customer`, balance 0, `verified: false`;
  - customer order: `awaiting_approval`, choices only, no price field, own uid, active account, open-orders limit for unverified customers through `users/{uid}.openOrders`;
  - session: token older than 30 days (`auth_time`) or older than `sessions/{uid}.signedOutAt` is refused everywhere;
  - worker: step fields only, in order, undo only the last step within 5 minutes by the same worker, paint → `ready` and the factory copy deleted in the same batch, never any read of `orders`;
  - admin money writes: the balance after = before ± the ledger entry in the same batch (`getAfter`), the security event in the same batch, ledger entries never updated or deleted;
  - `publicCatalog/current`, `publicConfig/delivery` and offers: admin only, offer fields validated.
  - **ملاحظة التنفيذ**: الاختبارات في `tools/test/rules/` (`access.test.ts` و `spark.test.ts`)، 68 اختبار خضرا. الـ 30 يوم والخروج من كل الأجهزة بيتحسبوا في الموقع والتطبيق (`sessionVerdict`) و `signedOutAt` في `users/{uid}`، مش `sessions/`. وحد الطلبات المفتوحة اسمه `pendingOrders`.
- [X] T134 Rewrite `firestore.rules` until every T133 test passes, and keep every older rules test green or update it with a note.
  - **ملاحظة التنفيذ**: `firestore.rules` اتكتبت من جديد بـ `getAfter`/`existsAfter`، وكل الاختبارات القديمة خضرا.

### تطبيق المدير وشاشة المصنع

- [X] T135 Replace every `FunctionsClient` call in the admin app with repository batched writes (approve with the final price from T132 and the order number from `counters/orders`, reject, cancel, mark delivered, record payment, adjust balance, set customer active, set verified), each with its security event; tests with `fake_cloud_firestore` per use case.
  - **ملاحظة التنفيذ**: `lib/core/services/operations_client.dart` بدل `functions_client.dart` (اتمسح)، ومعاه `order_pricing.dart` للسعر النهائي. الاختبارات بـ `fake_cloud_firestore` في `operations_client_test.dart`.
- [X] T136 `AutoApprover` (FR-006b) in `lib/features/orders/domain/auto_approver.dart`: while an admin is signed in, approves orders of verified customers in a transaction (two devices → one wins); stops when the final total differs from the customer's estimate and leaves the order for the admin; tests.
  - **ملاحظة التنفيذ**: شغال من `admin_shell.dart` طول ما المدير داخل. لو الإجمالي اتغير عن تقدير العميل بيرجع `PRICE_CHANGED` والطلب بيستنى المدير. الاختبارات في `auto_approver_test.dart`.
- [X] T137 Write `publicCatalog/current` (published models + active offers, one document) and the `price_change` / `offer_change` events in the same batch as every model or offer save; validate offers in Dart before saving; tests.
  - **ملاحظة التنفيذ**: `CatalogPublisher` بيبني `publicCatalog/current` ويكتب الحدث في نفس الـ batch مع كل حفظ موديل أو عرض.
- [X] T138 Factory screen: advance, undo and worker note as batched writes on `productionOrders` + field-only updates on `orders` (no read), `publicConfig/delivery.openOrders` kept in step; update `production_screen_test.dart`.
  - **ملاحظة التنفيذ**: الرش بيخلي `stage: 'done'` والنسخة بتفضل (عشان التراجع) لحد التسليم أو الإلغاء، وشاشة المصنع بتخفي `done`. `openOrders` بيتحدّث في `publicConfig/delivery`.

### الموقع (نسخة ثابتة)

- [X] T139 `site/next.config.ts` → `output: 'export'`; delete `src/proxy.ts`, `app/api/revalidate`, `apphosting.yaml`; catalog, offers and delivery from `publicCatalog/current` and `publicConfig/delivery` (build-time snapshot + live read); `/models/[slug]` built for every model at build time, new models served by one fallback page (`public/_redirects`).
  - **ملاحظة التنفيذ**: الموديل الجديد بعد الـ build بيتعرض من `404.html` (`LateModelPage`) بدل `_redirects`، وصفحة الطلب بقت `/orders/view?id=`. ملاحظة: لينك `/privacy` في الـ footer بيرجع 404 من قبل المرحلة دي.
- [X] T140 Sign-up with Firebase Auth from the browser + `users/{uid}` create; sign out everywhere through `sessions/{uid}.signedOutAt`; sign out at 30 days from `auth_time`; suspended account page.
  - **ملاحظة التنفيذ**: الخروج من كل الأجهزة بقى `users/{uid}.signedOutAt` (مافيش `sessions/`). التسجيل بيفحص كلمة المرور بـ HIBP (k-anonymity). لما الـ profile بيظهر من الكتابة المحلية قبل ما يوصل للسيرفر، السلة بتعيد الاستماع لحد 3 مرات.
- [X] T141 Order placement as one batch (order + `users/{uid}.openOrders` + empty cart), order id = idempotency key; "estimated price" wording on cart, checkout and order pages; order page shows the final price once approved.
  - **ملاحظة التنفيذ**: الحد في `users/{uid}.pendingOrders`. اتجرب في المتصفح على النسخة الثابتة والـ emulator: الطلب `awaiting_approval`، و `pendingOrders: 1`، والسلة اتمسحت.
- [X] T142 Security headers in `site/public/_headers` and a per-page hash CSP from `site/scripts/csp-hashes.mjs` run after `next build`; App Check with reCAPTCHA v3 on the site and Flutter web.
  - **ملاحظة التنفيذ**: `site/scripts/csp-hashes.mjs` بيحط CSP بالـ hashes في كل صفحة، وسطر CSP واحد في `_headers` (ومايتكررش لو اتشغل مرتين). القراءة REST للكتالوج بتبعت توكن App Check: في المتصفح من الـ SDK، ووقت الـ build من `APP_CHECK_DEBUG_TOKEN`.

### توقيع الصور

- [X] T143 [P] Cloudflare Worker `workers/upload-signature/` (TypeScript, `wrangler`): verifies the Firebase ID token with Google's public keys, checks `users/{uid}.role == 'admin'` through Firestore REST with the same token, signs one folder + random `public_id`; secret via `wrangler secret`; Vitest tests; the admin app calls it instead of `getUploadSignature`.
  - **ملاحظة التنفيذ**: `workers/upload-signature/`: `jose` للتوكن، وقراءة `users/{uid}` بنفس التوكن (الـ rules بتحكم)، والـ CORS لدومين شاشة التصنيع بس. 4 اختبارات خضرا، و `wrangler deploy --dry-run` بيبني.

### التنضيف والتشغيل

- [X] T144 Remove `functions/src/callables`, `triggers`, `scheduled` and the Functions emulator from `firebase.json`; move `migrate-v2` and `seed-emulator` to `tools/` (Admin SDK from the owner's machine); update root scripts and README.
  - **ملاحظة التنفيذ**: `functions/` اتشال، و `tools/` فيه الـ rules tests والـ seed والترحيل والاستيراد. الترحيل بقى يكتب `publicConfig/delivery` و `publicCatalog/current` (`tools/src/lib/public-catalog.ts`، والـ seed بيستخدمه برضه). اتشالت الـ TTL بتاعة `idempotency` و `rateLimits` من `firestore.indexes.json`، واتحدّث الـ README.
- [X] T145 Update the e2e suite (`site/tests/e2e/`) for the new flow: estimated price, admin approval through a test helper that runs the same batch as the app, verified customer auto-approval, session expiry; all quickstart scenarios pass.
  - **ملاحظة التنفيذ**: `tests/e2e/client-ops.ts` بيبعت نفس كتابات التطبيق والموقع بالـ client SDK كمستخدمين الـ seed، فالـ rules الحقيقية هي اللي بتحكم. 22 اختبار خضرا. الموافقة التلقائية وانتهاء الجلسة متغطيين بـ unit tests (`auto_approver_test.dart` و `session.test.ts`) مش e2e.
- [X] T146 Security review of the new rules, site and Worker; `npm audit`; headers checked locally; Lighthouse run.
  - **ملاحظة التنفيذ**: `npm audit --omit=dev`: صفر ثغرات. الـ headers اتراجعت في `site/out/_headers`. Lighthouse على النسخة الثابتة: Accessibility 100، و LCP بين 0.77 و 0.96 ثانية، و CLS ≤ 0.042، بس Performance بين 72 و 79 بسبب الـ TBT (1.1–1.9 ثانية بإبطاء CPU 4× والـ emulators شغالة). جربت أأجّل تحميل Firebase لوقت الـ idle، ومافرقش في القياس، فرجعته. **المرجع هو PageSpeed على الموقع المنشور** (deploy.md، جزء 8).
- [X] T147 Rewrite `docs/deploy.md` and `docs/security-setup.md` for Spark + Cloudflare (no Blaze): App Check reCAPTCHA v3, Firestore rules deploy, Cloudflare Pages from `main`, Worker deploy and secret, domain, factory web on Firebase Hosting; T126/T127 point to it. Update `quickstart.md`.
  - **ملاحظة التنفيذ**: `docs/security-setup.md` و `docs/deploy.md` اتكتبوا من جديد لـ Spark + Cloudflare، ومعاهم `quickstart.md`. النسخة الاحتياطية بـ `gcloud firestore export` محتاجة Blaze، والبديل مكتوب.

**Checkpoint**: مفيش أي Cloud Function، وكل الاختبارات خضرا، والنشر كله على خطط مجانية.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: مالهاش اعتماديات.
- **Foundational (Phase 2)**: بعد Setup، وبتوقف كل السيناريوهات لحد ما تخلص.
  - T038 و T039 و T040 خطوات يدوية في Firebase Console و Cloudinary، وصاحب المشروع هو اللي بيعملها.
- **US1 (Phase 3)**: بعد Foundational.
- **US3 (Phase 4)**: بعد Foundational. بيحتاج طلبات موجودة، ممكن من الـ seed أو من US1.
- **US2 (Phase 5)**: بعد Foundational. بيعرض طلبات US1، بس ينفع يتجرب بطلبات الـ seed.
- **US5 و US6 و US4 (Phases 6–8)**: بعد Foundational، ومستقلين عن بعض.
- **US7 (Phase 9)**: بعد US1، لأنه بيعدّل السلة و `placeOrder`.
- **Polish (Phase 10)**: بعد السيناريوهات المطلوبة. T121 بالذات بعد إطلاق الموقع.

### Within Each Story

- الـ tests المعلّمة ⚠️ تتكتب الأول، ولازم تفشل.
- بعدين server (Functions)، وبعدين الموقع والتطبيق.
- الـ domain قبل الـ data قبل الـ presentation في Flutter.

### Parallel Opportunities

- Setup: T002 و T003 و T004 و T005 و T007 و T008 و T009 بالتوازي بعد T001.
- Foundational: كل الـ tests من T010 لـ T014 بالتوازي. والتنفيذ من T015 لـ T018 بالتوازي. والـ lib من T027 لـ T032 بالتوازي. وأساس الموقع (T041–T050) وأساس Flutter (T051–T055) بالتوازي مع بعض.
- بعد Foundational: US1 (الموقع) و US3 (Flutter) ينفع يمشوا بالتوازي، لأنهم ملفات مختلفة تماماً.
- US5 و US6 و US4 بالتوازي مع بعض.

## Parallel Example: User Story 1

```text
# Tests together:
Task: T056 registerCustomer integration tests
Task: T057 placeOrder integration tests
Task: T058 approve/reject integration tests

# Website building blocks together (after T059–T061):
Task: T062 register page
Task: T063 login + reset pages
Task: T065 catalog data access
Task: T066 ModelPreview recolor component
Task: T067 option pickers
Task: T069 models grid
Task: T070 home page
```

## Implementation Strategy

### MVP First (US1 + US3 + US2)

1. **Phase 1 و 2**: الأساس، ومعاه الخطوات اليدوية T038 لـ T040.
2. **Phase 3 (US1)**: نتحقق بالسيناريوهات 1 و 3–7.
3. **Phase 4 (US3)**: نتحقق بالسيناريوهات 8–11.
4. **Phase 5 (US2)**: نتحقق بالسيناريوهات 2 و 12 و 13.
5. **قبل الإطلاق**: T125 (الأمان)، و T126 (الترحيل)، و T127 (النشر). الكتالوج بيدخل بالسكريبت T020.
6. **بعد الإطلاق**: T121، شيل شاشات العميل من التطبيق.

### Incremental Delivery بعد MVP

1. **US5 (الكتالوج)**: المدير يستقل عن السكريبت.
2. **US6**: الحسابات.
3. **US4**: الواتساب والطباعة.
4. **US7**: العروض.

كل واحد فيهم بيتجرب ويتنشر لوحده.

## Notes

- كل الفلوس بالقروش كأرقام صحيحة، والسعر النهائي بيتحسب على السيرفر بس.
- ممنوع أي سعر أو رصيد في `productionOrders`، والـ tests في T035 و T122 بتتأكد من ده.
- اعمل commit بعد كل مهمة أو مجموعة صغيرة، ووقف عند كل checkpoint وجرّب.
