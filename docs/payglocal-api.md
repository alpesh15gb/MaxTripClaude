# PayGlocal Payment Gateway: Integration Notes (MaxTravel)

Researched 2026-12-10. Docs host: `https://payglocal.in/docs/` (`docs.payglocal.in` 302-redirects there).
Index of all pages: `https://payglocal.in/docs/llms.txt`.

> **Verified vs unverified**
> - Everything marked **[V]** was read on an official PayGlocal docs page (sources at the end).
> - Everything marked **[U]** is from prior knowledge of PayGlocal's sample client code and was NOT found on a public page. Confirm with PayGlocal's sample-client repo (they share it on request: merchant.support@payglocal.in / your PayGlocal rep) before go-live.
> - The official docs are internally inconsistent in a few places (noted under Gotchas). Build the adapter so these are config switches.

---

## 1. Environments and base URLs

| Env | REST API | Control Center (GCC, keys/dashboard) |
|---|---|---|
| UAT / sandbox | `https://api.uat.payglocal.in` [V] | `https://gcc.uat.payglocal.in` [V] |
| Production | `https://api.prod.payglocal.in` [V, Key Mgmt + request-construction pages] **or** `https://api.payglocal.in` [V, OpenAPI spec + API reference pages] | `https://gcc.prod.payglocal.in` [V] |

Production host appears two ways in the official docs. Put it in env (`PAYGLOCAL_BASE_URL`) and confirm the exact host with PayGlocal at go-live.

Keys are environment-specific; production access only after contract execution [V]. TLS 1.3 [V].

## 2. Endpoints (Payment APIs, all under `/gl/v1/payments`)

| Purpose | Method | Path | Notes |
|---|---|---|---|
| Initiate hosted checkout (PayCollect / GPI) | POST | `/gl/v1/payments/initiate/paycollect` | Also used for SI mandate creation and auth-only (body differs) [V] |
| Initiate auth-only (alt) | POST | `/gl/v1/payments/initiate` | `captureTxn: false` [V payload-templates] |
| Transaction status | GET | `/gl/v1/payments/{gid}/status` | `{id}` may be `gid` or `merchantTxnId`; or call pre-signed `data.statusUrl` [V] |
| Refund (full/partial) | POST | `/gl/v1/payments/{gid}/refund` | `refundType` `F` or `P` [V] |
| Capture (auth & capture flow) | POST | `/gl/v1/payments/{gid}/capture` | [V] |
| Auth reversal | POST | `/gl/v1/payments/{gid}/reversal` (payload-templates page) / `/auth-reversal` (overview diagram) | [V, inconsistent] |
| SI sale / SI status / SI pause-cancel | POST/POST/PUT | `/gl/v1/payments/si/sale`, `/gl/v1/payments/si/status` | Not needed for MaxTravel [V] |

For MaxTravel only **initiate/paycollect, status, refund** are needed (sale with auto-capture).

## 3. Authentication: JWS (+ optional JWE)

### Headers on every `/gl/v1/payments/*` call [V]
| Header | Value |
|---|---|
| `x-gl-token-external` | RSA-signed JWS token (compact, 3 parts) |
| `x-gl-merchantid` | Your MID |
| `x-gl-kid` | Key ID of the private key used to sign |
| `x-gl-kid-mid` | Only for portfolio/child merchants: parent MID (child MID goes in body `merchantId`) [V] |
| `Content-Type` | `text/plain` when the body is a JWE (request-construction page); `application/json` when body is plain JSON (OpenAPI spec) [V, both] |

### Two modes documented
1. **Encrypted mode (recommended by PayGlocal: `payloadEncryption=true` "strongly recommended for all environments")** [V]
   - Body = **JWE** (5 parts `header.encryptedKey.iv.ciphertext.tag`) of the JSON payload, encrypted with **PayGlocal's public cert (PUBCERT)** [V].
   - Header `x-gl-token-external` = **JWS** signed with **your private key (PVT-KEY)** over a **SHA-256 digest of the JWE** [V].
   - Sample helper names in docs: `generateJWE(payload, pgPublicKey, merchantId, publicKid)`, `generateJWS(jwe, privateKey, merchantId, privateKid)`, `generateJWEAndJWS(...) -> { jweToken, jwsToken }` [V].
2. **Signed-only mode** (OpenAPI spec): body = plain JSON, JWS protected header [V]:
   ```json
   { "alg": "RS256", "kid": "<merchant-key-id>", "iss": "<merchant-id>", "x-gl-enc": "false", "is-digested": "true" }
   ```
   JWS payload = the exact JSON body, or its SHA-256 digest when `is-digested=true` [V].
   PayGlocal's integration lead confirms whether your MID requires JWE [V].

### Exact token construction (from PayGlocal sample client) [U]
Use `jose` (npm). Algorithms: RSA 2048 keys [V]; JWS `RS256` [V]; JWE `alg: RSA-OAEP-256`, `enc: A128CBC-HS256` [U].

```ts
import { CompactEncrypt, CompactSign, importSPKI, importPKCS8, importX509 } from 'jose';
import crypto from 'crypto';

const now = Date.now();
// 1) JWE  [U]
const jwe = await new CompactEncrypt(new TextEncoder().encode(JSON.stringify(payload)))
  .setProtectedHeader({
    alg: 'RSA-OAEP-256',
    enc: 'A128CBC-HS256',
    iat: String(now),          // ms epoch as string
    exp: 300000,               // validity window in ms (5 min)
    kid: PUBLIC_KID,           // PayGlocal public key id
    'issued-by': MERCHANT_ID,
  })
  .encrypt(payglocalPublicKey); // importSPKI / importX509 of PUBCERT

// 2) JWS over SHA-256 digest of the JWE string  [U]
const digest = crypto.createHash('sha256').update(jwe).digest('base64');
const jws = await new CompactSign(new TextEncoder().encode(JSON.stringify({
    digest,
    digestAlgorithm: 'SHA-256',
    exp: 300000,
    iat: String(now),
  })))
  .setProtectedHeader({
    alg: 'RS256',
    kid: PRIVATE_KID,
    'x-gl-merchantId': MERCHANT_ID,
    'issued-by': MERCHANT_ID,
    'is-digested': 'true',
    'x-gl-enc': 'true',
  })
  .sign(merchantPrivateKey); // importPKCS8 of PVT-KEY

// POST body = jwe (text/plain); header x-gl-token-external = jws
```
For **GET status** the docs do not say what is signed [V: explicitly absent]. Sample client [U] signs a digest of the request path (e.g. `/gl/v1/payments/{gid}/status`) in the same JWS payload shape, with `x-gl-enc: 'false'`. Alternative that avoids signing entirely: call the pre-signed `data.statusUrl` returned by initiate (it already carries `x-gl-token`) [V].

### Key files [V]
| File | Who owns | Naming | KID |
|---|---|---|---|
| PVT-KEY (merchant private key, `.pem`) | You; downloadable **once** at creation in GCC > Key Management > API Keys > Create New Key > Download Key; lost = create new | `<kid>_<mid>.pem` e.g. `884hiurh-..._paygmerchant.pem` | text before first `_` |
| PUBCERT (PayGlocal public key/cert) | PayGlocal | `<kid>_glocal.pem` (dashboard page) / `<kid>_glocal.cert` (request-construction page) | text before `_glocal` |

Sample-client config keys [V]: `merchantId`, `privateKeyPath`, `publicCertPath`, `privateKeyKid`, `publicCertKid`, `payloadEncryption`.
Suggested env: `PAYGLOCAL_MID`, `PAYGLOCAL_PRIVATE_KEY_PEM`, `PAYGLOCAL_PRIVATE_KID`, `PAYGLOCAL_PUBLIC_CERT_PEM`, `PAYGLOCAL_PUBLIC_KID`, `PAYGLOCAL_BASE_URL`, `PAYGLOCAL_ENCRYPT=true`.

## 4. Requests and responses

### 4.1 Initiate (PayCollect GPI) [V]
`POST {base}/gl/v1/payments/initiate/paycollect`

Fields: `merchantTxnId` (req, alphanumeric 4-50), `merchantUniqueId` (opt, alnum 15-40, idempotency/recon), `paymentData.totalAmount` (req, **decimal string**, up to 4 dp), `paymentData.txnCurrency` (req, ISO-4217 upper e.g. `INR`), `paymentData.billingData` (required for **flight bookings**, digital goods, services), `riskData` (`customerData`, `shippingData`, `orderData`, `flightData`, `lodgingData`, `cabData`), `merchantCallbackURL` (req), `captureTxn` (opt, `false` = auth-only).
billingData keys: `firstName, lastName, emailId, callingCode, phoneNumber, addressStreet1, addressStreet2, addressCity, addressState, addressStateCode, addressPostalCode, addressCountry` (ISO-3166 alpha-3 e.g. `IND` per GPI page; templates use alpha-2 `US`).
Do NOT send `cardData`, `tokenData`, `authenticationData` in PayCollect.

Flight example (from official payload templates):
```json
{
  "merchantUniqueId": "MTX20261210ABCDEFG",
  "merchantTxnId": "MTFL12345678",
  "paymentData": {
    "totalAmount": "5432.00",
    "txnCurrency": "INR",
    "billingData": { "firstName": "Sam", "lastName": "Thomas", "emailId": "sam@example.com",
      "callingCode": "+91", "phoneNumber": "9999999999", "addressCountry": "IND" }
  },
  "riskData": {
    "flightData": [{
      "journeyType": "ONEWAY",
      "ticketNumber": "TJS102200000000",
      "reservationDate": "20261210",
      "legData": [{
        "routeId": "1", "legId": "1", "flightNumber": "6E2134",
        "departureAirportCode": "DEL", "departureCity": "Delhi", "departureCountry": "IN",
        "departureDate": "2026-12-20T06:00:00Z",
        "arrivalAirportCode": "BOM", "arrivalCity": "Mumbai", "arrivalCountry": "IN",
        "arrivalDate": "2026-12-20T08:10:00Z",
        "carrierCode": "6E", "airlineServiceClass": "ECONOMY"
      }],
      "passengerData": [{ "firstName": "Sam", "lastName": "Thomas" }]
    }]
  },
  "merchantCallbackURL": "https://maxtravel.example/api/payments/payglocal/callback"
}
```
`journeyType`: `ONEWAY` | `RETURN`. Return trips: legs grouped by `routeId` (1 = onward, 2 = return), `legId` per segment. `reservationDate` `YYYYMMDD`.

Hotel `riskData`:
```json
{ "lodgingData": [{ "checkInDate": "20261220", "checkOutDate": "20261222", "city": "Mumbai", "country": "IN",
  "lodgingType": "Hotel", "lodgingName": "Lake View", "rating": "4", "cancellationPolicy": "NC" }] }
```
Cab `riskData`:
```json
{ "cabData": [{ "legData": [{ "routeId": "1", "legId": "1", "pickupDate": "2026-12-20T09:00:00Z" }],
  "passengerData": [{ "firstName": "Sam", "lastName": "Thomas" }] }] }
```

Success response (200):
```json
{
  "gid": "gl_9c2645ed09edb22e",
  "status": "INPROGRESS",
  "message": "Transaction Created Successfully",
  "timestamp": "02/06/2026 21:47:33",
  "reasonCode": "200",
  "data": {
    "redirectUrl": "https://api.uat.payglocal.in/gl/payflow-ui/?x-gl-token=...",
    "statusUrl": "https://api.uat.payglocal.in/gl/v1/payments/gl_9c2645ed09edb22e/status?x-gl-token=...",
    "merchantTxnId": "MTFL12345678"
  },
  "errors": null
}
```
Redirect the browser (HTTP GET) to `data.redirectUrl`. Store `gid` + `statusUrl` against the order. (PayCollect overview page shows `status: "CREATED"` in its example; GPI page says `INPROGRESS`. Treat both as "pending".)

### 4.2 Callback to `merchantCallbackURL` (browser return) [V]
- PayGlocal **POSTs** (form-encoded) to `merchantCallbackURL`; token in form field **`x-gl-token`** (JWS, header `alg: RS256` + `kid`).
- Decoded payload fields: `country, amount, gid, merchantId, cardType, merchantTxnId, paymentMethod, currency, cardBrand, status`.
- Official sample only base64-decodes the payload **without verifying the signature**. Do better: verify with PayGlocal's PUBCERT (`jose.compactVerify(token, pgPublicKey)`), check `merchantId === PAYGLOCAL_MID`, then **always re-confirm via the status API** before issuing tickets.
- Next.js: route handler must parse `application/x-www-form-urlencoded` (`await req.formData()`), then 303-redirect the user to a success/failure page.

### 4.3 Webhook (server-to-server) [V]
- POST to a webhook URL that PayGlocal configures on your MID (request via account manager / merchant.support@payglocal.in). No self-serve.
- Same payload fields as callback. Docs give **no signature scheme and no header names**; only advise checking `merchantId`. SDK page claims "webhook signature verification" exists in the SDK [V, no details]. Treat webhook as a trigger only and re-query status API.
- Return HTTP 200 fast, process async; slow responses get retried (no formal retry policy documented).

### 4.4 Status [V]
`GET {base}/gl/v1/payments/{gid}/status` with `x-gl-token-external`, `x-gl-merchantid`, `x-gl-kid`.
```json
{
  "gid": "gl_a057c68620b83a33618l890YrX2",
  "status": "SENT_FOR_CAPTURE",
  "message": "Transaction is sent_for_capture",
  "timestamp": "02/06/2026 21:49:23",
  "reasonCode": "GL-201-001",
  "data": {
    "transactionCreationTime": "02/06/2026 21:48:42",
    "gid": "gl_o-a057c68620b83a33fl890YrX2",
    "payment-method": "CARD",
    "Amount": "100",
    "txnCurrency": "CAD",
    "merchantTxnId": "23AEE8CB6B62EE2AF07",
    "CardBrand": "VISA",
    "CardType": "CREDIT",
    "Country": "CANADA",
    "Currency": "INR",
    "processor": "payglocal",
    "detailedMessage": "Sent for capture successfully",
    "reasonCode": "GL-201-001",
    "authApprovalCode": "831000",
    "status": "SENT_FOR_CAPTURE"
  },
  "errors": null
}
```
Note mixed-case keys in `data` (`Amount`, `CardBrand`, `payment-method`). `payment-method` values: `CARD`, `UPI_INTENT`, `INB`, `ZIP`. UPI adds `upiTxnAmount`, `upiTxnCurrency`. 404 = unknown id, 401 = bad JWS.

### 4.5 Refund [V]
`POST {base}/gl/v1/payments/{gid}/refund`
```json
{ "merchantUniqueId": "RFMTX20261210ABCD", "merchantTxnId": "REFUND-MTFL12345678-1",
  "refundType": "P", "paymentData": { "totalAmount": "2500.00", "txnCurrency": "INR" } }
```
Full refund: `"refundType": "F"` and omit `paymentData.totalAmount`. Multiple partials allowed up to captured total. If still `AUTHORIZED` (not captured) use auth reversal instead.
Response:
```json
{ "gid": "gl_refund_abcdef123", "status": "SENT_FOR_REFUND", "timestamp": "10/01/2026 15:00:00", "reasonCode": "",
  "data": { "gid": "gl_refund_abcdef123", "originalGid": "gl_9c2645ed09edb22e", "status": "SENT_FOR_REFUND", "refundAmount": "2500.00" } }
```
(The refund spec also lists `x-gl-auth`/`x-gl-digest` at spec level; those belong to the Partner Onboarding HMAC scheme and appear to be a copy-paste artefact. Use JWS headers.)

## 5. Status values [V]

| Status | Meaning | MaxTravel action |
|---|---|---|
| `INPROGRESS` / `CREATED` | Initiated, customer not done | pending |
| `SENT_FOR_CAPTURE` | **The only success status** for a sale | mark PAID, proceed to TripJack book/confirm |
| `AUTHORIZED` | Auth only, capture pending | pending (only if `captureTxn:false`) |
| `ISSUER_DECLINE` | Bank declined | failed |
| `GENERAL_DECLINE` | PayGlocal risk declined | failed |
| `CUSTOMER_CANCELLED` | User cancelled on hosted page | failed / abandoned |
| `ABANDONED` | User left | abandoned (admin "where customer left off") |
| `REQUEST_ERROR` | Field error in request | failed |
| `SENT_FOR_REFUND` | Refund accepted | refund pending/processed |

Reason codes seen: `GL-201-001` (sent for capture), `VALIDATION_ERROR`, `UNAUTHORIZED`.

## 6. Errors [V]
```json
{ "gid": "gl_...", "timestamp": "10/01/2026 15:00:00", "reasonCode": "VALIDATION_ERROR", "data": {}, "errors": null,
  "errorDetails": [ { "field": "paymentData.totalAmount", "message": "This field is required" } ] }
```
400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED` (bad `x-gl-token-external` or digest), 404 unknown gid. Spec example uses `fieldName` instead of `field` in one place: accept both.

## 7. Recommended flow for MaxTravel

1. User completes traveller details; server calls TripJack **review** (fresh price, `bookingId`).
2. Server creates internal order (`merchantTxnId` = our order id, alnum only), amount = TripJack fare + MaxTravel margin - promo, as string with 2 dp.
3. Server calls `initiate/paycollect` (JWE+JWS), stores `gid`, `statusUrl`; returns `redirectUrl` to client; client `window.location = redirectUrl`.
4. PayGlocal POSTs `x-gl-token` to callback -> verify signature -> call **status API** -> if `SENT_FOR_CAPTURE` call TripJack book (or confirm-book for a held booking) -> redirect user to confirmation page that polls our order.
5. Webhook (if configured) runs the same idempotent "finalise order" routine.
6. Reconciliation cron: orders `PAYMENT_PENDING` > 15 min -> status API; if TripJack booking fails after capture -> automatic refund (`refundType: F`) + alert admin.

## 8. Gotchas
- Amounts are **strings**, not numbers (`"5432.00"`). Status response returns `Amount` without decimals sometimes.
- `merchantTxnId` must be alphanumeric 4-50 (no hyphens in initiate per field rule; refund templates use hyphens; keep ids alnum to be safe).
- Production host ambiguity (`api.payglocal.in` vs `api.prod.payglocal.in`).
- `Content-Type` ambiguity (`text/plain` for JWE body vs `application/json`).
- Billing data required for flight bookings (else risk declines).
- Callback is a browser POST (form). Next.js app router: don't use JSON body parser; also CSRF/same-site cookies won't be present on a cross-site POST, so look up the order by `merchantTxnId`, not session.
- Webhook signature scheme undocumented publicly; never trust webhook/callback alone.
- Private key downloadable only once.
- `timestamp` format `DD/MM/YYYY HH:MM:SS` (IST presumably) - parse manually.
- Separate HMAC scheme (`x-gl-auth`, `x-gl-digest`, base `https://api.onboard.uat.payglocal.in`, `/gcc/v2/partner/...`) is for **partner merchant onboarding** only; not needed.
- Third-party npm package `@mohit2404/payglocal-js-client` exists but is NOT official; PayGlocal's official SDKs (Node.js with TS types, Python, Java) are distributed via their sample-client GitHub repo on request.

## 9. Sources (official, fetched 2026-12-10)
- Docs index: https://payglocal.in/docs/llms.txt
- Payment flow / request construction (JWE body, JWS header, generateJWE/JWS): https://payglocal.in/docs/merchant/payment-flow.md
- Request construction (config keys, headers, base URLs): https://payglocal.in/docs/key-management/request-construction.md
- Key management overview (PVT-KEY, PUBCERT, RSA 2048, env URLs): https://payglocal.in/docs/key-management/overview.md
- Private key download & naming: https://payglocal.in/docs/key-management/private-key
- Dashboard & key management (file naming, token structure): https://payglocal.in/docs/getting-started/dashboard-and-key-management.md
- PayCollect GPI initiate: https://payglocal.in/docs/api-reference/payments-v2/paycollect/gpi.md
- PayCollect overview: https://payglocal.in/docs/merchant/paycollect/overview.md
- OpenAPI GPI spec (JwsTokenAuth header fields): https://payglocal.in/docs/openapi-v2-paycollect-gpi.yaml
- Get transaction status: https://payglocal.in/docs/api-reference/payments-v2/common/get-transaction-status.md
- Refund: https://payglocal.in/docs/api-reference/payment/refund.md
- Payload templates (flight/hotel/cab/refund): https://payglocal.in/docs/api-reference/payload-templates.md
- Callback handling (Node): https://payglocal.in/docs/api-reference/callback-handling.md
- Payment response handling (statuses): https://payglocal.in/docs/merchant/payment-response-handling.md
- Webhooks: https://payglocal.in/docs/merchant/webhooks.md
- SDKs: https://payglocal.in/docs/merchant/sdks.md
- Authentication (partner HMAC scheme): https://payglocal.in/docs/authentication.md
- Payment APIs overview: https://payglocal.in/docs/api-reference/payment/overview.md

Not reachable: direct `curl` to docs.payglocal.in was refused by this environment's network proxy (WebFetch used instead). No official public GitHub/npm SDK found.
