# TripJack B2B Travel API: Integration Notes (MaxTravel)

Researched 2026-12-10.

> **Verified vs unverified - READ FIRST**
> - TripJack does **not** publish its API documentation on the open web. Its docs are given to registered B2B partners together with test credentials (third-party integrator Technoheaven states the full docs are provided once you have test credentials). The doc host `apidoc.tripjack.com` could not be fetched (robots.txt unreachable); no other official public page with endpoints exists; searches for endpoint names returned no official page. Per instructions, no caches/mirrors/Scribd copies were used.
> - Therefore **every endpoint path, field name and JSON shape below is [U] = unverified**, written from prior knowledge of TripJack's v1 REST API (FMS = flight, HMS = hotel, OMS = order management). It is believed accurate for the long-standing v1 API but must be checked against the PDF/Postman docs TripJack sends with credentials. Build adapters with types isolated in one module so field fixes are cheap.
> - **[V] = verified** on an official TripJack page: only the product list on tripjack.com (Flights, Hotels, Cabs, Visa, Insurance, Trains).

---

## 1. Environments, auth [U]

| Env | Base URL |
|---|---|
| Test / UAT | `https://apitest.tripjack.com` |
| Production | `https://api.tripjack.com` |

Headers on every call:
```
apikey: <TRIPJACK_API_KEY>
Content-Type: application/json
```
- Auth is a static API key in header **`apikey`** (lower-case). Keys are environment-specific. Production also usually requires **IP whitelisting** of your server egress IPs (plan a static egress IP for the Next.js backend; Vercel serverless has dynamic IPs).
- All calls are `POST` with JSON (except a few static-data GETs).
- Payment to TripJack is from your **prepaid agency wallet/credit limit**; `paymentInfos[].amount` debits it. Customer money is collected by MaxTravel via PayGlocal.

## 2. Common response envelope and errors [U]
```json
{ "status": { "success": true, "httpStatus": 200 }, "metaInfo": {} }
```
Error:
```json
{ "errors": [ { "errCode": "2502", "message": "Fare not available", "details": "..." } ],
  "status": { "success": false, "httpStatus": 400 } }
```
Always check `status.success` (HTTP 200 can still carry `success:false`). Price-change info comes via `alerts[]` on review.

---

## 3. FLIGHTS

### 3.1 Endpoint table [U]

| Step | Method | Path |
|---|---|---|
| Search | POST | `/fms/v1/air-search-all` |
| Fare rules | POST | `/fms/v1/farerule` |
| Review / price check (returns `bookingId`, SSR) | POST | `/fms/v1/review` |
| Seat map | POST | `/fms/v1/seat` |
| Book (instant, with payment) / Hold (no payment) | POST | `/oms/v1/air/book` |
| Fare validate (before confirming a hold) | POST | `/oms/v1/air/fare-validate` |
| Confirm held booking | POST | `/oms/v1/air/confirm-book` |
| Release hold | POST | `/oms/v1/air/unhold` |
| Booking details / ticket status | POST | `/oms/v1/booking-details` |
| Amendment charges (cancel/reissue quote) | POST | `/oms/v1/air/amendment/amendment-charges` |
| Submit amendment (cancel) | POST | `/oms/v1/air/amendment/submit-amendment` |
| Amendment status | POST | `/oms/v1/air/amendment/amendment-details` |

### 3.2 Search `POST /fms/v1/air-search-all` [U]
Request:
```json
{
  "searchQuery": {
    "cabinClass": "ECONOMY",
    "paxInfo": { "ADULT": "1", "CHILD": "0", "INFANT": "0" },
    "routeInfos": [
      { "fromCityOrAirport": { "code": "DEL" }, "toCityOrAirport": { "code": "BOM" }, "travelDate": "2026-12-20" },
      { "fromCityOrAirport": { "code": "BOM" }, "toCityOrAirport": { "code": "DEL" }, "travelDate": "2026-12-24" }
    ],
    "searchModifiers": { "pft": "REGULAR" },
    "preferredAirline": [ { "code": "6E" } ]
  }
}
```
- `searchModifiers.isDirectFlight: true` returns only direct flights (including ones that land on the way). Send it only for a non-stop search. `isConnectingFlight` appears to be the same kind of flag for connecting flights, so do not send it on a normal search.
- `cabinClass`: `ECONOMY` | `PREMIUM_ECONOMY` | `BUSINESS` | `FIRST`.
- `paxInfo` counts are strings. Max 9 (adult+child), infants <= adults.
- One `routeInfos` item = one-way; two = return; 2-6 = multi-city.
- `pft` (passenger fare type): `REGULAR` | `STUDENT` | `SENIOR_CITIZEN` | `ARMED_FORCES` | `DOCTORS_NURSES`.

Response (trimmed):
```json
{
  "searchResult": {
    "tripInfos": {
      "ONWARD": [
        {
          "sI": [
            {
              "id": "1234",
              "fD": { "aI": { "code": "6E", "name": "IndiGo", "isLcc": true }, "fN": "2134", "eT": "320" },
              "stops": 0, "so": [], "duration": 130,
              "da": { "code": "DEL", "name": "Indira Gandhi Intl", "cityCode": "DEL", "city": "Delhi", "country": "India", "countryCode": "IN", "terminal": "Terminal 1" },
              "aa": { "code": "BOM", "name": "Chhatrapati Shivaji", "cityCode": "BOM", "city": "Mumbai", "country": "India", "countryCode": "IN", "terminal": "Terminal 1" },
              "dt": "2026-12-20T06:00", "at": "2026-12-20T08:10",
              "iand": false, "isRs": false, "sN": 0
            }
          ],
          "totalPriceList": [
            {
              "id": "R2-1-8-1_0_...",
              "fareIdentifier": "PUBLISHED",
              "fd": {
                "ADULT": {
                  "fC": { "BF": 4200.0, "TAF": 1032.0, "TF": 5232.0, "NF": 5180.0 },
                  "afC": { "TAF": { "AGST": 210.0, "YQ": 0, "OT": 822.0, "MF": 0, "MFT": 0 } },
                  "sR": 9,
                  "bI": { "iB": "15 Kg", "cB": "7 Kg" },
                  "rT": 1, "cc": "ECONOMY", "cB": "T", "fB": "TIP", "mI": false
                }
              },
              "sri": "", "msri": [], "messages": [], "tai": { "tbi": {} }
            }
          ]
        }
      ],
      "RETURN": [ ]
    }
  },
  "status": { "success": true, "httpStatus": 200 }
}
```
Key abbreviations: `sI` segments; `fD` flight designator; `aI` airline info; `fN` flight number; `eT` equipment; `da`/`aa` departure/arrival airport; `dt`/`at` local datetimes; `so` stopover airports; `sN` segment number; `iand` is-arrival-next-day; `isRs` return segment; `fd` fare detail by pax type; `fC` fare components (`BF` base, `TAF` taxes & fees, `TF` total fare, `NF` net fare = what TripJack charges you); `afC` additional fare components; `sR` seats remaining; `bI` baggage (`iB` check-in, `cB` cabin); `rT` refundable type (0 non-refundable, 1 refundable, 2 partially); `cc` cabin class; `cB` class of booking; `fB` fare basis; `mI` meal included.
- `tripInfos` keys: `ONWARD`, `RETURN` (domestic return: pick one from each, send both price ids), `COMBO` (international return / multi-city / special return: one price id covers the whole trip), and for multi-city `0`,`1`,... per leg.
- `fareIdentifier` values seen: `PUBLISHED`, `CORPORATE`, `SME`, `SPECIAL_RETURN`, `COUPON`, `FLEXI`, `SALE`, `FAMILY`, `PREMIUM_FLEX`, `STUDENT`, `SENIOR_CITIZEN`, `INSTANTPUR`, etc. Display as fare "brand" cards. Treat unknown values gracefully.
- `totalPriceList[].id` = **priceId** used in fare rule and review.

### 3.3 Fare rule `POST /fms/v1/farerule` [U]
```json
{ "id": "<priceId>", "flowType": "SEARCH" }
```
(`flowType`: `SEARCH` with priceId, `REVIEW` or `BOOKING_DETAIL` with `"id": "<bookingId>"`.)
Response:
```json
{ "fareRule": { "DEL-BOM": { "tfr": {
    "CANCELLATION": [ { "amount": 3500, "additionalFee": 300, "policyInfo": "...", "st": "4", "et": "8760", "pp": "HOURS" } ],
    "DATECHANGE":   [ { "amount": 3000, "additionalFee": 300, "policyInfo": "..." } ],
    "NO_SHOW":      [ { "policyInfo": "..." } ],
    "SEAT_CHARGEABLE": [ ] } } },
  "status": { "success": true } }
```
Some airlines return free-text `miscInfo`/`fr` instead of structured `tfr`.

### 3.4 Review `POST /fms/v1/review` [U]
```json
{ "priceIds": [ "<onwardPriceId>", "<returnPriceId>" ] }
```
Response (trimmed):
```json
{
  "tripInfos": [ { "sI": [ { "id": "1234", "...": "...",
      "ssrInfo": {
        "BAGGAGE": [ { "code": "XBPA", "amount": 1800.0, "desc": "Prepaid Excess Baggage 5 Kg" } ],
        "MEAL":    [ { "code": "VGML", "amount": 400.0, "desc": "Veg Meal" } ]
      } } ],
      "totalPriceList": [ { "fd": { "ADULT": { "fC": { "TF": 5232.0, "NF": 5180.0 } } }, "id": "...", "fareIdentifier": "PUBLISHED" } ] } ],
  "searchQuery": { "...": "..." },
  "bookingId": "TJS102201234567",
  "totalPriceInfo": { "totalFareDetail": { "fC": { "BF": 4200.0, "TAF": 1032.0, "TF": 5232.0, "NF": 5180.0 }, "afC": { "TAF": { "AGST": 210.0, "OT": 822.0 } } } },
  "alerts": [ { "type": "FAREALERT", "oldFare": 5100.0, "newFare": 5232.0 } ],
  "conditions": {
    "ffas": [], "isa": true,
    "dob": { "adobr": false, "cdobr": true, "idobr": true },
    "iecr": false,
    "dc": { "ida": false, "idm": false },
    "isBA": true,
    "st": 900,
    "sct": "2026-12-10T22:30:00",
    "gst": { "gstappl": true, "igm": false },
    "pcs": { "pped": true, "pid": true, "pm": true }
  },
  "status": { "success": true, "httpStatus": 200 }
}
```
- `bookingId` (e.g. `TJS1...`) is created here; it is the key for seat map, book, booking details.
- `alerts[].type === "FAREALERT"` -> show "price changed" modal before payment.
- `conditions`: `st` session time (seconds) left to book; `isBA` hold/block allowed; `dob.adobr/cdobr/idobr` DOB required for adult/child/infant; `pcs` passport conditions (`pm` mandatory, `pped` expiry date, `pid` issue date); `gst.gstappl` GST applicable, `gst.igm` GST mandatory; `iecr` emergency contact required; `isa` seat applicable.
- SSR codes are per segment: book with `key` = segment `id`.

### 3.5 Seat map `POST /fms/v1/seat` [U]
```json
{ "bookingId": "TJS102201234567" }
```
Response:
```json
{ "tripSeatMap": { "tripSeat": { "1234": {
    "sData": { "row": 30, "column": 6 },
    "sInfo": [ { "seatNo": "12A", "code": "12A", "amount": 350.0, "isBooked": false, "isLegroom": false, "isAisle": false,
                 "seatPosition": { "row": 12, "column": 1 } } ] } } },
  "status": { "success": true } }
```

### 3.6 Book `POST /oms/v1/air/book` [U]
Instant ticket (with `paymentInfos`) - omit `paymentInfos` to **hold** (only when `conditions.isBA` true).
```json
{
  "bookingId": "TJS102201234567",
  "paymentInfos": [ { "amount": 5632.0 } ],
  "travellerInfo": [
    {
      "ti": "Mr", "fN": "Sam", "lN": "Thomas", "pt": "ADULT", "dob": "1990-05-12",
      "pNum": "P1234567", "eD": "2030-01-01", "pNat": "IN", "pid": "2020-01-01",
      "ssrBaggageInfos": [ { "key": "1234", "code": "XBPA" } ],
      "ssrMealInfos":    [ { "key": "1234", "code": "VGML" } ],
      "ssrSeatInfos":    [ { "key": "1234", "code": "12A" } ]
    },
    { "ti": "Master", "fN": "Leo", "lN": "Thomas", "pt": "CHILD", "dob": "2018-03-01" },
    { "ti": "Ms", "fN": "Mia", "lN": "Thomas", "pt": "INFANT", "dob": "2025-06-01" }
  ],
  "gstInfo": { "gstNumber": "07AAAAA0000A1Z5", "email": "acc@corp.com", "registeredName": "Corp Pvt Ltd", "mobile": "9999999999", "address": "New Delhi" },
  "deliveryInfo": { "emails": [ "sam@example.com" ], "contacts": [ "9999999999" ] }
}
```
- `ti`: `Mr`, `Mrs`, `Ms`, `Master`, `Miss`. `pt`: `ADULT` | `CHILD` | `INFANT`.
- `paymentInfos[].amount` must equal review total (`totalPriceInfo.totalFareDetail.fC.TF`) **plus selected SSR/seat amounts**. Mismatch -> error.
- Response: `{ "bookingId": "TJS102201234567", "status": { "success": true, "httpStatus": 200 } }`. Ticketing can be async: poll booking-details.
- Corporate portal: `gstInfo` with the company's GSTIN.

### 3.7 Hold -> confirm [U]
1. `POST /oms/v1/air/book` without `paymentInfos` -> order `ON_HOLD`, PNR created.
2. Before payment capture/confirm: `POST /oms/v1/air/fare-validate` `{ "bookingId": "..." }` (fare may have changed).
3. `POST /oms/v1/air/confirm-book` `{ "bookingId": "...", "paymentInfos": [ { "amount": 5632.0 } ] }`.
4. To drop: `POST /oms/v1/air/unhold` `{ "bookingId": "...", "pnrs": [ "ABC123" ] }`.
Holds expire per airline time limit (see booking-details `timeLimit`/`holdTimeLimit`).

### 3.8 Booking details `POST /oms/v1/booking-details` [U]
```json
{ "bookingId": "TJS102201234567", "requirePaxPricing": true }
```
Response (trimmed):
```json
{
  "order": { "bookingId": "TJS102201234567", "amount": 5632.0, "markup": 0, "status": "SUCCESS",
             "deliveryInfo": { "emails": [ "sam@example.com" ], "contacts": [ "9999999999" ] }, "createdOn": "2026-12-10T22:15" },
  "itemInfos": { "AIR": {
      "tripInfos": [ { "sI": [ { "...": "..." } ] } ],
      "travellerInfos": [ { "ti": "Mr", "fN": "Sam", "lN": "Thomas", "pt": "ADULT",
          "pnrDetails": { "DEL-BOM": "ABC123" }, "ticketNumberDetails": { "DEL-BOM": "6E1234567890" } } ],
      "totalPriceInfo": { "totalFareDetail": { "fC": { "TF": 5632.0 } } } } },
  "gstInfo": { },
  "status": { "success": true, "httpStatus": 200 }
}
```
Order `status` values: `SUCCESS` (ticketed/confirmed), `ON_HOLD`, `PENDING` (ticketing in progress, keep polling), `IN_PROGRESS`, `PAYMENT_SUCCESS`, `UNCONFIRMED`, `ABORTED`, `FAILED`, `CANCELLED`.
Ticket presence: `ticketNumberDetails` populated (LCCs may have only PNR in `pnrDetails`).

### 3.9 Cancellation / amendment [U]
Quote:
```json
POST /oms/v1/air/amendment/amendment-charges
{ "bookingId": "TJS102201234567", "type": "CANCELLATION", "remarks": "Customer request",
  "trips": [ { "src": "DEL", "dest": "BOM", "departureDate": "2026-12-20",
               "travellers": [ { "fn": "Sam", "ln": "Thomas" } ] } ] }
```
Omit `trips` to cancel the whole booking. Response: per-trip `amendmentInfo` with `ADULT: { amendmentCharges, refundAmount, totalFare }`.
Submit: same body to `/oms/v1/air/amendment/submit-amendment` -> `{ "bookingId": "...", "amendmentId": "A1234...", "status": {...} }`.
Track: `/oms/v1/air/amendment/amendment-details` `{ "amendmentId": "A1234..." }` -> `amendmentStatus`: `REQUESTED` | `ASSIGNED` | `PENDING` | `PROCESSING` | `SUCCESS` | `REJECTED`; `refundableAmount`.
Cancellations are often processed offline by TripJack ops (minutes to hours), so poll.

---

## 4. HOTELS

### 4.1 Endpoint table [U]

| Step | Method | Path |
|---|---|---|
| Search (list) | POST | `/hms/v1/hotel-searchquery-list` |
| Hotel detail (rooms/options) | POST | `/hms/v1/hotelDetail-search` |
| Cancellation policy of an option | POST | `/hms/v1/hotel-cancellation-policy` |
| Review / price check (returns `bookingId`) | POST | `/hms/v1/hotel-review` |
| Book (instant or hold) | POST | `/oms/v1/hotel/book` |
| Confirm held booking | POST | `/oms/v1/hotel/confirm-book` |
| Booking details | POST | `/oms/v1/booking-details` (same as air; `itemInfos.HOTEL`) |
| Cancel | POST | `/oms/v1/hotel/cancel-booking/{bookingId}` |
| Static: city list / hotel static | GET/POST | `/hms/v1/static-cities` and static hotel data endpoints (names vary; check docs) |

TripJack also has a newer static-content/"v3" hotel API for some partners; confirm which version your credentials are for.

### 4.2 Search `POST /hms/v1/hotel-searchquery-list` [U]
```json
{
  "searchQuery": {
    "checkinDate": "2026-12-20",
    "checkoutDate": "2026-12-22",
    "roomInfo": [ { "numberOfAdults": 2, "numberOfChild": 1, "childAge": [ 6 ] } ],
    "searchCriteria": { "city": "699261", "nationality": "106", "currency": "INR" },
    "searchPreferences": { "ratings": [ 3, 4, 5 ], "fsc": true }
  },
  "sync": true
}
```
`city` = TripJack city id from static data; `nationality` = TripJack country id (`106` = India). `fsc` = fetch special category.
Response:
```json
{
  "searchResult": {
    "his": [ {
      "id": "100000012345",
      "name": "Lake View",
      "img": [ { "url": "https://...", "sz": "Standard" } ],
      "rt": 4,
      "gl": { "ln": "72.8", "lt": "19.0" },
      "ad": { "adr": "Andheri East", "postalCode": "400069", "city": { "name": "Mumbai" }, "country": { "name": "India" } },
      "pops": [ { "fc": [ "BREAKFAST" ], "tpc": 7400.0 } ],
      "pt": "HOTEL",
      "uid": "..."
    } ],
    "size": 250
  },
  "status": { "success": true }
}
```
`his` = hotel infos; `id` = **hid**; `rt` star rating; `pops[].tpc` cheapest total price; `fc` facilities/inclusions.

### 4.3 Hotel detail `POST /hms/v1/hotelDetail-search` [U]
```json
{ "id": "100000012345" }
```
Response (trimmed):
```json
{ "hotel": { "id": "100000012345", "name": "Lake View", "des": "...", "img": [ ], "fl": [ "Wifi", "Pool" ],
  "ops": [ {
    "id": "opt_7d1c...",
    "ris": [ { "id": "room_1", "rc": "Deluxe Room", "rt": "Deluxe King", "srn": "Deluxe King Room",
               "adt": 2, "chd": 1, "mb": "Breakfast", "tp": 7400.0,
               "tfcs": { "BF": 6300.0, "TAF": 1100.0, "TF": 7400.0, "NF": 7250.0 },
               "imgs": [ ] } ],
    "cnp": { "ifra": true, "pd": [ { "fdt": "2026-12-10T00:00", "tdt": "2026-12-18T00:00", "am": 0 } ] },
    "ddt": "2026-12-18T00:00",
    "inst": [ { "type": "BOOKING_NOTES", "msg": "..." } ]
  } ] },
  "status": { "success": true } }
```
`ops` = room **options** (one option = combination of rooms for all requested rooms); `ops[].id` = **optionId**; `ris` room infos; `mb` meal basis; `cnp` cancellation policy (`ifra` is-fully-refundable-allowed, `pd` penalty slabs); `ddt` free-cancellation deadline.

### 4.4 Cancellation policy `POST /hms/v1/hotel-cancellation-policy` [U]
```json
{ "id": "100000012345", "optionId": "opt_7d1c..." }
```

### 4.5 Review `POST /hms/v1/hotel-review` [U]
```json
{ "hotelId": "100000012345", "optionId": "opt_7d1c..." }
```
Response: `{ "hInfo": { ... selected option ... }, "bookingId": "TJS2012345678", "query": { ... }, "alerts": [ { "type": "PRICE_CHANGE", "oldFare": 7400, "newFare": 7600 } ], "conditions": { "isBA": true, "st": 900, "pcs": { "pm": false } }, "status": { "success": true } }`.

### 4.6 Book `POST /oms/v1/hotel/book` [U]
```json
{
  "bookingId": "TJS2012345678",
  "roomTravellerInfo": [
    { "travellerInfo": [
        { "ti": "Mr", "pt": "ADULT", "fN": "Sam", "lN": "Thomas" },
        { "ti": "Master", "pt": "CHILD", "fN": "Leo", "lN": "Thomas" } ] }
  ],
  "deliveryInfo": { "emails": [ "sam@example.com" ], "contacts": [ "9999999999" ], "code": [ "+91" ] },
  "type": "HOTEL",
  "paymentInfos": [ { "amount": 7400.0 } ]
}
```
One `roomTravellerInfo` entry per room, in the order of `roomInfo`. PAN (`pan`) may be required per traveller for some suppliers (see review `conditions`). Omit `paymentInfos` for hold, then `POST /oms/v1/hotel/confirm-book` `{ "bookingId": "...", "paymentInfos": [ { "amount": 7400.0 } ] }`.

### 4.7 Booking details [U]
`POST /oms/v1/booking-details` `{ "bookingId": "TJS2012345678" }` -> `order.status` (same enum as air) and `itemInfos.HOTEL.hInfo` with `ops[].ris[].supplierBookingId`/confirmation number.

### 4.8 Cancel [U]
`POST /oms/v1/hotel/cancel-booking/TJS2012345678` (empty body) -> `{ "status": { "success": true } }`, then poll booking-details until `CANCELLED`. Refund amount per `cnp` slabs.

---

## 5. Cabs / transfers and travel insurance via TripJack API

| Product | On TripJack portal | Via API? | Evidence |
|---|---|---|---|
| Cabs | Yes [V - tripjack.com lists "Cabs"] | **Unknown** | No public API docs; no third-party integrator mentions a TripJack cab/transfer API (Technoheaven/adivaha pages cover hotels/flights only). |
| Insurance | Yes [V - tripjack.com lists "Insurance"] | **Unknown** | Same. Air review responses may carry an insurance add-on for some routes [U]. |

Action: ask the TripJack account manager whether cab/transfer and insurance APIs are included in MaxTravel's contract. Until confirmed, build cabs and insurance behind a provider interface (`CabProvider`, `InsuranceProvider`) with a mock/manual-fulfilment implementation (booking request recorded, ops team fulfils, admin panel shows it) so the UI ships now and a real supplier can be plugged in.

---

## 6. End-to-end flow (MaxTravel)

**Flight**
1. `air-search-all` -> cache results (Redis, key = hash(searchQuery), TTL ~10 min) -> apply MaxTravel margin rules to `TF` for display (keep `NF`/`TF` for accounting).
2. User picks fare(s) -> `farerule` (on demand in a drawer).
3. `review` with `priceIds` -> show `alerts`, start countdown from `conditions.st`, render SSR from `ssrInfo`, optional `seat` map.
4. Traveller form validated against `conditions` (DOB/passport/GST).
5. Create internal order; PayGlocal initiate for (TripJack total + SSR + margin - promo + convenience fee).
6. On PayGlocal `SENT_FOR_CAPTURE` (status API verified): `oms/v1/air/book` with `paymentInfos` = TripJack amount only (not our margin).
   - Option: hold first (`book` without payment) before payment, then `fare-validate` + `confirm-book` after payment - reduces fare-jump failures, only if `isBA`.
7. Poll `booking-details` until `SUCCESS` (or `FAILED` -> refund via PayGlocal).
8. Email/SMS e-ticket from booking details.

**Hotel**: search -> detail -> cancellation-policy -> review (`bookingId`) -> pay -> book -> booking-details.

## 7. Gotchas [U unless noted]
- Docs are partner-only; field names above must be diffed against the official docs on receipt.
- `apikey` header + IP whitelist in production; dynamic serverless IPs will fail. Route TripJack calls through a fixed-IP egress (e.g. a small proxy/VM or Vercel Secure Compute).
- Search responses are large (hundreds of KB); compress and trim before sending to the browser.
- `priceId`s expire quickly (~15-30 min); `bookingId` session time is `conditions.st` seconds.
- `paymentInfos.amount` must match TripJack's expected amount exactly (including SSR), not the customer-facing price.
- Domestic return = two price ids (ONWARD + RETURN); international return = one `COMBO` price id.
- `PENDING` after book is normal for some airlines; don't show failure; poll for up to ~10 min, then alert ops.
- Cancellation is asynchronous (amendment workflow), not an instant refund.
- Wallet balance: insufficient TripJack wallet balance makes book fail; monitor balance (user/balance endpoint exists for partners; check docs).
- Never expose `NF` (net fare) or the apikey to the browser.

## 8. Sources
- TripJack home page (product list: Flights, Hotels, Cabs, Visa, Insurance, Trains) [V]: https://www.tripjack.com
- TripJack B2B portal page (flights, hotels, white label; no API docs) [V]: https://tripjack.com/home/b2b-portal-for-travel-agents
- Technoheaven, third party: TripJack hotel API endpoints types (search, availability, detail, pre-book, book, cancel); docs supplied with test credentials: https://www.technoheaven.com/tripjack-xml-out.aspx
- adivaha, third party (no endpoint details): https://www.adivaha.com/tripjack-flight-api-integration.html , https://www.adivaha.com/tripjack-integration.html
- Tried, not reachable: `https://apidoc.tripjack.com/` (robots.txt unreachable). Web searches for `air-search-all`, `hotel-searchquery-list`, `fms/v1`, `apitest.tripjack.com` returned no official page.
