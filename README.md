# MaxTravel

Travel booking platform for MaxTravel: a customer website, an admin panel and a corporate portal in one Next.js app.

- **Customer site** (`/`): flights (one way and round trip), hotels, cabs and travel insurance, with checkout, promo codes, GST details, payment, booking page, invoice and "My trips".
- **Admin panel** (`/admin`): dashboard, all bookings (filters, CSV export, cancel and refund, retry supplier, resend confirmation), abandoned carts and funnels (where each shopper left off, with a copy-ready recovery message), promo codes, markup rules with a price tester, convenience fees and GST, customers, corporate accounts (approve sign-ups, wallet top-ups, credit limits), settings.
- **Corporate portal** (`/corporate`): company sign-up, travel policy, employees (single and bulk import), approvals, bookings on behalf of employees, wallet or credit billing, reports with CSV export.

Suppliers: **TripJack** for flights, hotels and cabs (Cabs API v2), **TripSafe by TripJack** for travel insurance, **PayGlocal** for payments. Everything also runs in a built-in **sandbox mode** with realistic data, so the whole app works before API keys arrive.

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env          # sandbox mode by default
npm run setup                 # creates the SQLite database and loads demo data
npm run dev                   # http://localhost:3000
```

Production build: `npm run build && npm start`.
Tests: `npm test` (pricing rules, promo codes, PayGlocal request signing, booking and payment flows, corporate approvals and wallet billing).

### Demo logins (from the seed data)

| Where | Email | Password |
| --- | --- | --- |
| Admin panel `/admin/login` | admin@maxtravel.in | Admin@123 |
| Customer `/login` | demo@maxtravel.in | Demo@123 |
| Corporate travel admin `/corporate/login` | travel@acme.test | Corp@123 |
| Corporate approver | manager@acme.test | Corp@123 |
| Corporate employee | employee@acme.test | Corp@123 |

Change or remove these accounts before going live.

In sandbox mode the payment step opens MaxTravel's own test page (`/pay/sandbox/...`) where you can pay or simulate a failure. No money moves.

## How it is built

| Part | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, server actions), React 19, TypeScript |
| Styling | Tailwind CSS 4, Plus Jakarta Sans, original SVG illustrations |
| Database | Prisma ORM; SQLite locally, PostgreSQL in production |
| Auth | Signed session cookie (JWT, `jose`), bcrypt passwords, roles: customer, admin, corporate admin, approver, traveller |
| Payments | PayGlocal hosted checkout (JWE + JWS signing), webhook and status check |
| Suppliers | Adapter per product in `src/lib/providers` |

Key folders:

- `src/app/(site)`: customer pages. `src/app/admin`: admin panel. `src/app/corporate`: corporate portal.
- `src/lib/providers`: `mock/` sandbox adapters, `tripjack/` live adapters (flights, hotels, `cabs.ts`) and `tripsafe/` (insurance plans and rate card). Switch with `SUPPLIER_MODE`.
- `src/lib/payments`: `payglocal.ts` (live) and `mock.ts` (sandbox). Switch with `PAYMENT_MODE`.
- `src/lib/booking/service.ts`: the booking lifecycle (draft, traveller details, promo, approval, payment, supplier booking, invoice, automatic refund if the supplier fails, cancellation).
- `src/lib/pricing`: markup rules, convenience fee, GST and promo maths (pure functions, unit tested).
- `src/lib/funnel.ts`: tracks each shopper's furthest step for the abandoned-cart view.
- `docs/`: notes on the TripJack, TripJack Cabs, TripSafe and PayGlocal APIs gathered during the build.

### Booking lifecycle

`DRAFT` → (`PENDING_APPROVAL` for corporate trips outside policy) → `PENDING_PAYMENT` → `CONFIRMED`, or `PAYMENT_FAILED` (customer can retry), `FAILED` (supplier refused after payment; refunded automatically), `CANCELLED`, `REJECTED`.

Corporate bookings are paid from the company wallet or credit line instead of the gateway, unless the company is set to pay by card.

### Pricing

Customer price = supplier net + markup + add-ons + convenience fee + GST on (markup + fee) − promo discount.
The most specific markup rule wins (company > airline/city > route > cabin/stars > domestic/international > catch-all), then priority. Each rule can have a floor and a cap. Admins can test any scenario on the Margins page.

## Going live

1. **Database.** Production runs on Postgres. `npm run vercel-build` (used automatically on Vercel) makes a Postgres copy of `prisma/schema.prisma` in `prisma/postgres/`, generates the client, runs `prisma db push`, seeds the demo data only when the database has no users, then runs `next build`. Local dev keeps using SQLite. On Vercel, connect a Postgres store (for example Neon) to the project so `DATABASE_URL` (and `DATABASE_URL_UNPOOLED`) are set. Before real customers use it, replace the demo accounts: create the real admin user (for example with a one-off script using `hashPassword` from `src/lib/auth.ts`) and remove the seeded ones. `FORCE_SEED=1` re-seeds and wipes all data, so never set it on a live site.
2. **App settings.** Set `APP_URL` to the public https address (used for payment callbacks and email links) and `AUTH_SECRET` to a long random string.
3. **TripJack.** Get the API key from TripJack and ask them to whitelist the server's outbound IP. Set `SUPPLIER_MODE=tripjack`, `TRIPJACK_API_KEY`, and `TRIPJACK_BASE_URL` (test first, then production). TripJack's documentation is partner-only, so the request and response mapping in `src/lib/providers/tripjack/` follows their published samples and must be checked against the test environment before launch (see `docs/tripjack-api.md`, items marked unverified).
4. **PayGlocal.** From the PayGlocal dashboard get the merchant id, the two key ids and the key files. Put the files in `keys/` (git-ignored) or pass them as `PAYGLOCAL_PRIVATE_KEY_PEM` / `PAYGLOCAL_PUBLIC_KEY_PEM`. Set `PAYMENT_MODE=payglocal` and `PAYGLOCAL_BASE_URL` (UAT first, then production). Register `https://<your-domain>/api/payments/callback` as the callback URL and `https://<your-domain>/api/payments/webhook` as the webhook. Successful payments are always re-checked with PayGlocal's status API before a ticket is issued.
5. **Cabs.** Built on the TripJack Cabs API v2 (`src/lib/providers/tripjack/cabs.ts`, notes in `docs/tripjack-cabs-api.md`). It switches with `SUPPLIER_MODE` like flights and hotels. Set `TRIPJACK_CABS_BASE_URL`, `TRIPJACK_CABS_API_KEY` (or reuse `TRIPJACK_API_KEY`) and the agent id, email and phone TripJack gives you. Bookings are paid from the TripJack wallet, so keep it topped up. Run TripJack's UAT test cases and keep the JSON logs: TripJack needs them for go-live certification. Confirm in UAT that `netAmount` and `grossAmount` are sent the way TripJack expects. The cab-with-flight ("embedded") API is not used.
6. **Insurance (TripSafe).** TripJack's TripSafe documents list the six plans and their covers but have no booking API and no prices. The plans are in `src/lib/providers/tripsafe/plans.ts`. Enter TripJack's TripSafe rates in **Admin → Insurance rates** and tick "confirmed"; live mode hides insurance until then. A paid policy shows as being issued: issue it on TripJack, then open the booking in Admin and use **Mark as issued** with the TripSafe ID, which emails the customer. TripSafe is international only, and needs each traveller's passport number and date of birth.
7. **Email.** Set `SMTP_URL` and `MAIL_FROM` to send booking confirmations (and enable "Resend confirmation" in the admin panel).
8. **Business details.** Replace the placeholder seller GSTIN and address on the invoice (`src/app/(site)/booking/[id]/invoice`), the support phone and email in Admin → Settings, and the hotel/cab photos if real ones are available. Have finance confirm that GST is charged on markup plus convenience fee.

## Known limits

- Travel policy "insurance mandatory" is stored but not yet enforced at checkout.
- Corporate credit-line increase requests are recorded for the admin but not processed automatically.
- New employee passwords are shown once on screen to the corporate admin (no invite email yet).
