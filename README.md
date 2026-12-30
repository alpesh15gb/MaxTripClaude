# MaxTravel

Travel booking platform for MaxTravel: a customer website, an admin panel and a corporate portal in one Next.js app.

- **Customer site** (`/`): flights (one way and round trip), hotels, cabs and travel insurance, with checkout, promo codes, GST details, payment, booking page, invoice and "My trips".
- **Admin panel** (`/admin`, or the address set in `ADMIN_PATH`): dashboard, all bookings (filters, CSV export, cancel and refund, retry supplier, resend confirmation), abandoned carts and funnels (where each shopper left off, with a copy-ready recovery message), promo codes, markup rules with a price tester, convenience fees and GST, customers, corporate accounts (approve sign-ups, wallet top-ups, credit limits), settings.
- **Corporate portal** (`/corporate`): company sign-up, travel policy, employees (single and bulk import), approvals, bookings on behalf of employees, wallet or credit billing, reports with CSV export.

Suppliers: **TripJack** for flights, hotels, cabs and **TripSafe** travel insurance, all on one API key, and **PhonePe** or **Razorpay** for payments. Everything also runs in a built-in **sandbox mode** with realistic data, so the whole app works before API keys arrive.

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

These passwords are public, so they are only used with the local SQLite file (or when you set `SEED_DEMO_PASSWORDS=1`). With any other database, or in production, the seed refuses to run unless `ALLOW_SEED=true` and `SEED_PASSWORD` (12 characters or more) are set. The demo logins then get that password, and it is never printed. The seed also stops when the database holds accounts that aren't demo data. If a site was seeded before this rule existed, change or remove these accounts.

In sandbox mode the payment step opens MaxTravel's own test page (`/pay/sandbox/...`) where you can pay or simulate a failure. No money moves.

## How it is built

| Part | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, server actions), React 19, TypeScript |
| Styling | Tailwind CSS 4, Plus Jakarta Sans, original SVG illustrations |
| Database | Prisma ORM; SQLite locally, PostgreSQL in production |
| Auth | Signed session cookie (JWT, `jose`), bcrypt passwords, roles: customer, admin, corporate admin, approver, traveller |
| Payments | Razorpay Standard Checkout, signature check, webhook and capture check (PayGlocal kept as a fallback) |
| Suppliers | Adapter per product in `src/lib/providers` |

Key folders:

- `src/app/(site)`: customer pages. `src/app/admin`: admin panel. `src/app/corporate`: corporate portal.
- `src/lib/providers`: `mock/` sandbox adapters, `tripjack/` live adapters (flights, hotels, `cabs.ts`) and `tripsafe/` (insurance plans and rate card). Switch with `SUPPLIER_MODE`.
- `src/lib/payments`: `phonepe.ts` and `razorpay.ts` (live), `payglocal.ts` (fallback) and `mock.ts` (sandbox). Switch with `PAYMENT_MODE`.
- `src/lib/booking/service.ts`: the booking lifecycle (draft, traveller details, promo, approval, payment, supplier booking, invoice, automatic refund if the supplier fails, cancellation).
- `src/lib/pricing`: markup rules, convenience fee, GST and promo maths (pure functions, unit tested).
- `src/lib/funnel.ts`: tracks each shopper's furthest step for the abandoned-cart view.
- `docs/`: notes on the TripJack, TripJack Cabs, TripSafe, PhonePe and PayGlocal APIs gathered during the build.

### Booking lifecycle

`DRAFT` → (`PENDING_APPROVAL` for corporate trips outside policy) → `PENDING_PAYMENT` → `CONFIRMED`, or `PAYMENT_FAILED` (customer can retry), `FAILED` (supplier refused after payment; refunded automatically), `CANCELLED`, `REJECTED`.

A payment only counts for the booking exactly as it was when the payment started. Changing travellers, extras or a promo code replaces payments that are still open. If money arrives that doesn't fit (another amount, a changed or already paid booking), nothing is booked, the money is refunded automatically and the desk gets an alert. If the gateway refuses that refund, the payment stays "Didn't match" on the admin booking page until it is returned by hand.

Corporate bookings are paid from the company wallet or credit line instead of the gateway, unless the company is set to pay by card.

### Pricing

Customer price = supplier net + markup + add-ons + convenience fee + GST on (markup + fee) − promo discount.
The most specific markup rule wins (company > airline/city > route > cabin/stars > domestic/international > catch-all), then priority. Each rule can have a floor and a cap. Admins can test any scenario on the Margins page.

## Going live

1. **Database.** Production runs on Postgres. `npm run vercel-build` (used automatically on Vercel) makes a Postgres copy of `prisma/schema.prisma` in `prisma/postgres/`, generates the client, runs `prisma db push`, then runs `next build`. It loads demo data only when `ALLOW_SEED=true` is set and the database has no users. Local dev keeps using SQLite. On Vercel, connect a Postgres store (for example Neon) to the project so `DATABASE_URL` (and `DATABASE_URL_UNPOOLED`) are set. Before real customers use it, replace the demo accounts: create the real admin user (for example with a one-off script using `hashPassword` from `src/lib/auth.ts`) and remove the seeded ones. `FORCE_SEED=1` together with `ALLOW_SEED=true` re-seeds and wipes all data, so never set them on a live site.
2. **App settings.** Set `APP_URL` to the public https address (used for payment callbacks and email links) and `AUTH_SECRET` to a long random string of at least 32 characters (`openssl rand -base64 48`). The server refuses to start without it, or with the example value from this repository. Changing it signs everyone out, and API keys saved in Admin → Settings and admin phone codes have to be set up again (unless `KEYS_ENCRYPTION_KEY` is set, which keeps the saved API keys readable).
3. **TripJack.** Get the API key from TripJack and ask them to whitelist the server's outbound IP. Set `SUPPLIER_MODE=tripjack`, `TRIPJACK_API_KEY`, and `TRIPJACK_BASE_URL` (test first, then production). TripJack's documentation is partner-only, so the request and response mapping in `src/lib/providers/tripjack/` follows their published samples and must be checked against the test environment before launch (see `docs/tripjack-api.md`, items marked unverified).
4. **PhonePe.** From the PhonePe Business Dashboard > Developer Settings get the client id, client version and client secret. Enter them in admin Settings > API keys with "Test or live" and "Take payments with: PhonePe", or set `PAYMENT_MODE=phonepe` and the `PHONEPE_*` variables. Create a webhook (SHA option) at `https://<your-domain>/api/webhooks/phonepe` with the four order and refund events. See `docs/phonepe-api.md`.
   **Or Razorpay.** From the Razorpay Dashboard get the key id and key secret (test keys start `rzp_test_`, live keys `rzp_live_`). Set `PAYMENT_MODE=razorpay`, `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Add a webhook at `https://<your-domain>/api/payments/webhook` with the events `payment.captured`, `payment.failed` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`. Every payment is checked with Razorpay's own API before a ticket is issued.
5. **Cabs.** Built on the TripJack Cabs API v2 (`src/lib/providers/tripjack/cabs.ts`, notes in `docs/tripjack-cabs-api.md`). It switches with `SUPPLIER_MODE` like flights and hotels. It uses the same `TRIPJACK_API_KEY`. Set `TRIPJACK_CABS_BASE_URL` and `TRIPJACK_PAY_USER_ID` (your TripJack wallet user id). Bookings are paid from the TripJack wallet, so keep it topped up. Run TripJack's UAT test cases and keep the JSON logs: TripJack needs them for go-live certification. Confirm in UAT that `netAmount` and `grossAmount` are sent the way TripJack expects. The cab-with-flight ("embedded") API is not used.
6. **Insurance (TripSafe).** TripJack's TripSafe documents list the six plans and their covers but have no booking API and no prices. The plans are in `src/lib/providers/tripsafe/plans.ts`. Enter TripJack's TripSafe rates in **Admin → Insurance rates** and tick "confirmed"; live mode hides insurance until then. A paid policy shows as being issued: issue it on TripJack, then open the booking in Admin and use **Mark as issued** with the TripSafe ID, which emails the customer. TripSafe is international only, and needs each traveller's passport number and date of birth.
7. **Email.** Set `SMTP_URL` and `MAIL_FROM` to send booking confirmations (and enable "Resend confirmation" in the admin panel).
8. **Business details.** Replace the placeholder seller GSTIN and address on the invoice (`src/app/(site)/booking/[id]/invoice`), the support phone and email in Admin → Settings, and the hotel/cab photos if real ones are available. Have finance confirm that GST is charged on markup plus convenience fee.

## Known limits

- Travel policy "insurance mandatory" is stored but not yet enforced at checkout.
- Corporate credit-line increase requests are recorded for the admin but not processed automatically.
- New employee passwords are shown once on screen to the corporate admin (no invite email yet).
