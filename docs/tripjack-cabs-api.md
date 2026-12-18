# TripJack Cabs API v2: integration notes

Source: "TripJack Cabs API Documentation v2" (20-02-2026), sent by the client. Code: `src/lib/providers/tripjack/cabs.ts`.

## Environments and auth

| | Base URL |
|---|---|
| UAT | `https://apitest-cabs.tripjack.com` |
| Production | `https://tripjack.com` |

Every call sends the header `apikey: <key>`. The key is generated in TripJack's portal (User detail → API configuration) after whitelisting the server's IPv4 address. Env: `TRIPJACK_CABS_BASE_URL` and the shared `TRIPJACK_API_KEY` (one key for flights, hotels, cabs and TripSafe).

## Flow used by MaxTravel

1. **Place search**: `POST /cabs/v1/google-places` `{ input }` → `data.places[{ id, displayLabel, name, value, order }]`. Proxied (and cached 10 min) by `GET /api/cabs/places?q=`, used by the cab search form.
2. **Lat/long**: `POST /cabs/v1/get-lat-long` `{ placeId }` → `data.location{lat,lng}`, `data.address{city,country,postalCode}`. Builds each `LocationDto` (`type: "location"`, `displayAddress`, `lat`, `long`, `address`).
3. **Quotes**: `POST /cabs/v2/quotes`
   - `pickupDate` `yyyy-MM-dd HH:mm` (at least 2 hours ahead), `returnDate` for round trips
   - `journeyType`: `airport_transfer` | `outstation` | `local` | `rental`; `tripType`: `oneway` | `roundtrip`
   - `passengers` 1–10, `quoteFilter.paxCount`
   - Response `data.quotesInfo[]` per vehicle (`vehicleType`, `vehicleCategory`, `label`, `paxCapacity`, `luggageCapacity`, `vehicleImages`) with `quotes[]` per vendor (`vendorId`, `quotationId`, `quoteChildId`, `fareBreakup{onwardFare, backwardFare, totalFare, totalTax}`, `policies{cancellationPolicy[{minHours, refundPercentage, description}], inclusions, exclusions, waitingTime, meetAndGreet, termsAndPolicies}`).
   - MaxTravel trip types map as: Airport → `airport_transfer`, One way / Round trip → `outstation`, Local (hourly) → `local`.
4. **Booking**: `POST /cabs/v2/booking` with `journeyInfo`, `routeDetail`, `quotationInfo{vehicleType, vehicleCategory, quoteId, childQuoteId, paxCount, luggageCount, vendorId}`, `pricingInfo{netAmount, addonsPrice, agentMarkup, grossAmount}`, `passengerDetail{firstName, lastName, email, phone, flightDetails{number}}`, `serviceRequest`, `consent: "yes"`, agent id, email and phone (`TRIPJACK_PAY_USER_ID`, `TRIPJACK_CABS_AGENT_EMAIL`, `_AGENT_PHONE`). Returns `data.id` (`TJS…`) with status `PAYMENT_PENDING`.
5. **Payment**: `POST /cabs/v1/payment/create` `{ amount, payUserId, paymentMedium: "WALLET", bookingId, opType: "DEBIT", product: "CAB", transactionType: "PAID_FOR_ORDER" }`. Paid from the TripJack wallet, only after PayGlocal has confirmed the customer's payment.
6. **Details**: `GET /cabs/v1/booking/details?bookingIds=` → `data[].order.status` (`PAYMENT_SUCCESS` = confirmed). Used after payment and by Admin → booking → Check status.
7. **Cancel**: `GET /cabs/v1/amendment?bookingId=&type=CANCELLATION` (charges), then `POST /cabs/v1/amendment` `{ bookingId, amendmentType: "CANCELLATION" }`.

Errors come back as `{ success: false, error: { code, message } }`; an expired or wrong key gives 401 `JWT_INVALID`.

## To check in UAT before go-live

- `pricingInfo`: we send `netAmount = totalFare − totalTax` and `grossAmount = totalFare`, with no agent markup (MaxTravel's margin is charged to the customer, not passed to TripJack). Confirm this is what TripJack expects.
- A paid booking whose details don't say `PAYMENT_SUCCESS` is kept as "confirmation in progress"; the admin can re-check it.
- Run TripJack's UAT test cases and keep the JSON request/response logs; TripJack asks for them for go-live certification.
- Not built: the Embedded API (cab added to a flight booking).
