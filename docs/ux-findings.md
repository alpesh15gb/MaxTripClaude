# UX findings: MaxTravel vs MakeMyTrip, Yatra, Cleartrip, Goibibo, Booking.com, Skyscanner

December 2026. Compared against public write-ups of these sites' flows (search, results, filters,
fare calendar, add-ons, checkout, manage booking, mobile) and Baymard's flight and hotel booking research.

## Already on par
- One-screen search with swap, recent searches (flights), popular routes, mobile bottom tabs.
- Results: Best / Cheapest / Fastest / Earliest tabs, stops, times, airlines, refundable and price filters,
  fare families (Saver / Flexi), date strip with prices, round-trip side-by-side picker with sticky total.
- Hotels: star, guest rating, price, property type, amenities, free cancellation, breakfast filters.
- Checkout: 3-step progress, fare summary, promo codes, add-ons.

## Gaps found and what changed
1. Speed: OTAs answer repeat searches from a short cache and recheck price before booking.
   Done: in-app cache, search starts while the form is filled, page shell shows at once, fare rechecked at booking and payment.
2. Manage booking without an account: every OTA lets you open a booking with its reference plus email or mobile.
   Done: "Find a booking" on My trips; guests see bookings from this device too.
3. Losing filters on Back: OTAs keep filters and sort when you return from a hotel or checkout.
   Done: flight and hotel filters and sort are kept per search for the browser tab.
4. Hotels: name/area search, pay-at-hotel filter and recent hotel searches (Booking.com, MMT).
   Done.
5. Fee surprise at checkout (Baymard's top drop-off reason): results showed fares without the convenience fee.
   Done: results say the fee and GST up front.

## Not done (bigger pieces, worth doing later)
- Hotel map view (needs a map provider key).
- Fare calendar for a whole month and fare alerts (each needs extra TripJack searches; mind look-to-book).
- Seat map selection (depends on TripJack seat-map access for your account).
- OTP sign-in by mobile (needs an SMS provider).
