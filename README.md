<div align="center">

<img src="docs/cover.png" alt="Length Factory" width="100%" />

<br/>

[![Flutter](https://img.shields.io/badge/Flutter-3.x-02569B?style=flat-square&logo=flutter&logoColor=white)](https://flutter.dev)
[![Dart](https://img.shields.io/badge/Dart-3.x-0175C2?style=flat-square&logo=dart&logoColor=white)](https://dart.dev)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20·%20Firestore%20·%20Functions-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com)
[![Platforms](https://img.shields.io/badge/Platforms-Web%20·%20Android%20·%20Windows-3DDC84?style=flat-square)](#getting-started)
[![License](https://img.shields.io/badge/License-MIT-8B5CF6?style=flat-square)](LICENSE)

**Ordering and production for a steam-iron body factory.**
Customers configure and order on a website. Admins run the catalog, orders, offers and
customer accounts from an app. The factory floor sees a production queue with no prices.

نظام طلبات وتصنيع لمصنع أجسام مكاوي البخار: موقع للعملاء، وتطبيق للإدارة، وشاشة للمصنع. واجهة عربية كاملة (RTL).

[Overview](#overview) · [Screenshots](#screenshots) · [Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started)

</div>

---

## Overview

Length Factory has three surfaces on one Firebase backend:

| Surface | Who | What it does |
|:--|:--|:--|
| **Website** (`site/`, Next.js) | Customers | Browse models, pick a thickness and two colours with a live recoloured preview, see the price and delivery estimate, order, follow orders, see their account |
| **Admin app** (Flutter, Android and Windows) | Admins | Dashboard, catalog with images and masks, offers and bundles, order approval and cancellation, invoices and WhatsApp messages, customer balances and payments, staff |
| **Factory screen** (Flutter web, Windows or Android) | Workers | The production queue: customer, quantities and colours, and three buttons (cut, weld, paint). No prices, ever |

Every price, total, charge and balance is computed on the server (Cloud Functions). The
clients only show what the server decided, and Firestore rules block any direct write to
money or order state.

## Screenshots

> Captured from the running app with sample data.

### Admin

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/admin-dashboard.png" width="220" alt="Dashboard"/><br/><sub><b>Dashboard</b><br/>Sales, dues and quick stats</sub></td>
    <td align="center"><img src="docs/screenshots/admin-dashboard-charts.png" width="220" alt="Charts"/><br/><sub><b>Charts</b><br/>7-day sales and order status</sub></td>
    <td align="center"><img src="docs/screenshots/admin-products.png" width="220" alt="Products"/><br/><sub><b>Products</b><br/>Stock filters and low-stock badges</sub></td>
    <td align="center"><img src="docs/screenshots/admin-orders.png" width="220" alt="Orders"/><br/><sub><b>Orders</b><br/>Search, status and payment filters</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/admin-order-details.png" width="220" alt="Order details"/><br/><sub><b>Order details</b><br/>Status flow, payment state, PDF invoice</sub></td>
    <td align="center"><img src="docs/screenshots/admin-customers.png" width="220" alt="Customers"/><br/><sub><b>Customers</b><br/>Balances and one-tap payments</sub></td>
    <td align="center"><img src="docs/screenshots/admin-customer-details.png" width="220" alt="Customer"/><br/><sub><b>Customer account</b><br/>Orders, payments, activate / suspend</sub></td>
    <td align="center"><img src="docs/screenshots/admin-team.png" width="220" alt="Team"/><br/><sub><b>Team</b><br/>Create and disable staff accounts</sub></td>
  </tr>
</table>

### Customer and worker

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/customer-store.png" width="220" alt="Store"/><br/><sub><b>Store</b><br/>Live search and stock badges</sub></td>
    <td align="center"><img src="docs/screenshots/customer-product.png" width="220" alt="Product"/><br/><sub><b>Product</b><br/>Quantity capped by available stock</sub></td>
    <td align="center"><img src="docs/screenshots/customer-checkout.png" width="220" alt="Checkout"/><br/><sub><b>Checkout</b><br/>Balance before and after the order</sub></td>
    <td align="center"><img src="docs/screenshots/customer-orders.png" width="220" alt="My orders"/><br/><sub><b>My orders</b><br/>Filter by status</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/customer-account.png" width="220" alt="Account"/><br/><sub><b>Account</b><br/>Balance and payment history</sub></td>
    <td align="center"><img src="docs/screenshots/worker-queue.png" width="220" alt="Worker queue"/><br/><sub><b>Worker queue</b><br/>Start, finish, add a note, print</sub></td>
    <td align="center"><img src="docs/screenshots/login.png" width="220" alt="Login"/><br/><sub><b>Sign in</b><br/>Role-based routing after login</sub></td>
    <td></td>
  </tr>
</table>

### Windows

<img src="docs/screenshots/desktop-dashboard.png" alt="Admin dashboard on Windows" width="100%"/>

## Features

**Website (customers)**
- Sign up and sign in with a strong-password check; the session is remembered
- Model pages with thickness and body/accessory colour pickers; the image recolours instantly (mask-based compositing), with reduced-motion support
- Live price breakdown (thickness price + premium colour surcharges − offer) and the current delivery estimate (3–8 working days, from the factory's load)
- Cart synced to the account and re-priced live; the server prices the order again on confirm and asks again if anything changed
- Offers page: discounts with the old price struck through and a countdown, and bundles with a per-model selector that adds one bundle line
- Orders with a status timeline, and an account page with the balance and statement (read-only; the admin controls it)
- A new customer's first order waits for the factory's approval

**Admin app**
- Dashboard: sales from charged orders, dues, open orders against factory capacity
- Catalog: models, thicknesses, colours with surcharges, base image and colour masks, combo photos, draft / published
- Offers: percent or amount discounts on chosen models, and bundles of 2–10 pieces with an optional premium-colour surcharge; scheduled start and end
- Orders: filters by status, production stage and date; approve or reject first orders; cancel with a full ledger reversal; mark delivered; PDF invoice or work order; WhatsApp message with or without prices
- Customers: ledger-based balances, payments, adjustments, verify or suspend; staff accounts
- Customers who sign in to the app are pointed to the website

**Factory screen**
- Oldest first, live, readable on a big screen
- Steps only in order (cut → weld → paint), with who and when, and a 5-minute undo
- Offline banner; buttons stay disabled until the connection is back

## Roles and permissions

| Capability | Admin | Customer | Worker |
|:--|:-:|:-:|:-:|
| Catalog and offers | manage | view published | – |
| Place orders | – | ✅ (website) | – |
| View orders | ✅ all | ✅ own | production copy only (no prices) |
| Prices and balances | ✅ | ✅ own, read-only | never |
| Approve, cancel, deliver orders | ✅ | – | – |
| Payments and adjustments | ✅ | – | – |
| Production steps | – | – | ✅ in order, with undo |

Roles are custom claims set by Cloud Functions. The rules are tested row by row
(`functions/test/rules`) against `specs/001-customer-website-orders/contracts/firestore-access.md`.

## Tech stack

| Area | Choice |
|:--|:--|
| Website | Next.js 16 (App Router, ISR with tag revalidation), React 19, Tailwind CSS 4, Motion |
| Backend | Cloud Functions for Firebase (TypeScript callables, triggers, scheduled jobs), Firestore, Identity Platform, App Check |
| Shared logic | `packages/shared` (`@lf/shared`): pricing, offers, delivery estimate and Zod schemas, used by the site and the functions; Flutter runs the same pricing cases |
| Admin app and factory screen | Flutter, Clean Architecture, Cubit (`flutter_bloc`), `get_it`, `dartz`, `go_router` |
| Images | Cloudinary, signed uploads only (signature from a callable) |
| Documents | `pdf` + `printing` (invoice and work order) |
| Tests | Vitest (shared, functions on the emulator, rules), Playwright + axe (website end to end and accessibility), Lighthouse CI, `flutter_test` / `bloc_test` / `mocktail` |

## Architecture

```
          Customers                     Admins                     Factory floor
              │                           │                              │
   ┌──────────▼──────────┐   ┌────────────▼───────────┐   ┌──────────────▼───────────┐
   │  site/  (Next.js)    │   │  Flutter admin app      │   │  Flutter factory screen   │
   │  ISR pages, cart     │   │  Android · Windows      │   │  web · Windows · Android  │
   └──────────┬──────────┘   └────────────┬───────────┘   └──────────────┬───────────┘
              │      callables, and reads the rules allow                 │ productionOrders only
   ┌──────────▼─────────────────────────────▼────────────────────────────▼────────────┐
   │  Cloud Functions: placeOrder, approveOrder, cancelOrder, recordPayment,           │
   │  advanceProductionStep, ... · triggers: onModelWrite, onOfferWrite, ...           │
   │  @lf/shared pricing · ledger · security events · site revalidation               │
   └───────────────────────────────────────┬──────────────────────────────────────────┘
                                           │
                    Firestore (rules: no client writes to money or order state)
```

- **Money on the server.** `placeOrder` prices orders with the shared pricing code. Every charge, payment, adjustment and reversal is a `ledger` entry, and the balance is updated in the same transaction.
- **Workers never receive a price.** Approved orders are copied to `productionOrders` without any money field, and workers cannot read `orders`.
- **Static, fresh pages.** Catalog and offer pages are cached and refreshed by tag when the admin saves (`/api/revalidate`), plus an hourly job for offers that start or end.
- **Audit trail.** Sign-ins, failures, approvals, cancellations and offer changes go to `securityEvents`.

<details>
<summary><b>Repository layout</b></summary>

```
site/                 Next.js website (customers)
  src/app/(site)/     pages: home, models, offers, cart, orders, account, auth
  src/components/     model preview, pickers, cart, offers, UI
  tests/e2e/          Playwright: order flow and accessibility
functions/            Cloud Functions (callables, triggers, scheduled) and their tests
packages/shared/      @lf/shared: pricing, offers, delivery, schemas
lib/                  Flutter: admin app (main.dart) and factory screen (main_factory.dart)
  features/           auth, catalog, offers, orders, accounts, dashboard, production, shell
emulator-seed/        local demo data for the emulators (fake accounts)
specs/                spec, plan, data model, contracts, tasks, quickstart
docs/                 security setup and deployment guides
```
</details>

## Getting started

**Requirements:** Node.js 20+, Java 21+ (for the Firestore emulator), Firebase CLI, Flutter 3.24+.

```powershell
npm install

# Emulators (Auth, Firestore, Functions) and demo data
npm run emulators          # terminal 1
npm run seed               # terminal 2 (fake accounts, see emulator-seed/README.md)

# Website on http://localhost:3000
npm run dev -w site

# Admin app against the emulators
flutter run -d windows --dart-define=USE_EMULATORS=true

# Factory screen on http://localhost:5050
flutter run -d chrome -t lib/main_factory.dart --web-port 5050 --dart-define=USE_EMULATORS=true
```

The admin app sends customers to the website. Pass its address at build time with
`--dart-define=SITE_URL=https://your-domain`.

**Tests**

```powershell
npm test -w @lf/shared
npm test -w functions                # with the emulators running
npm run test:rules -w functions
npm test -w site
npm run test:e2e -w site             # Playwright + axe, with the emulators and demo data
npm run lighthouse -w site           # after `npm run build -w site`
flutter test
```

**Going live:** follow [docs/security-setup.md](docs/security-setup.md) (Identity Platform,
App Check, Cloudinary, secrets), then [docs/deploy.md](docs/deploy.md) (migration, rules,
functions, website, factory screen).

## Roadmap

- [x] Admin app: dashboard, catalog, orders, customers and payments, staff
- [x] Factory screen: production queue without prices, steps in order, undo
- [x] Customer website: configurator with live recolour, cart, server-priced orders, approvals
- [x] Ledger-based accounts, cancellations with reversal, invoices and WhatsApp messages
- [x] Offers and bundles with scheduled start and end
- [ ] Push notifications (FCM)
- [ ] Excel customer reports and a QR code per order

## Author

**Osama Yosef** · Flutter developer, Cairo

[![GitHub](https://img.shields.io/badge/GitHub-osama--Yosef-181717?style=flat-square&logo=github)](https://github.com/osama-Yosef)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Osama%20Yosef-0A66C2?style=flat-square&logo=linkedin)](https://www.linkedin.com/in/osama-yosef-819268319)
[![Upwork](https://img.shields.io/badge/Upwork-Hire%20me-6FDA44?style=flat-square&logo=upwork&logoColor=white)](https://upwork.com/freelancers/~014ebd205ef38ca04c)
[![Email](https://img.shields.io/badge/Email-osamayosef038%40gmail.com-EA4335?style=flat-square&logo=gmail&logoColor=white)](mailto:osamayosef038@gmail.com)

Released under the [MIT License](LICENSE).
