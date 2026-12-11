# TripSafe insurance: integration notes

Sources: "TripSafe | Coverage Sheet" and "TripSafe Brochure", sent by the client. Code: `src/lib/providers/tripsafe/`.

## What TripSafe is

TripJack's international travel insurance and global assistance package. Insurance covers are underwritten by **Aditya Birla Health Insurance**; 24/7 assistance is by **Across Assist**. Plans: Classic Silver, Classic Gold, Silver Plus, Gold Plus, Platinum, Titanium. Covers and deductibles (USD, per traveller) are copied exactly from the coverage sheet into `plans.ts`. The brochure also lists CyberSafe for one month, a free data eSIM (72 countries) and Blue Ribbon Bags baggage protection with every plan.

## What the documents don't have

- **No booking API.** There is nothing to call to quote or issue a policy.
- **No prices.**

So MaxTravel:

1. Builds the six plans from the coverage sheet.
2. Prices them from a **rate card** the admin keeps in **Admin → Insurance rates** (net INR per traveller per trip-length band, plus age loadings). Your insurance margin from Margins & markups is added on top. The card is stored in the `Setting` table under `tripsafe.rateCard`.
3. Sandbox mode ships placeholder rates and issues a test TripSafe ID (`TSSBX…`) on payment.
4. Live mode sells insurance only after the rate card is marked confirmed. A paid policy is shown to the customer as being issued; the team issues it on TripJack and records the TripSafe ID with **Mark as issued** on the booking, which emails the customer.

International trips only. Checkout asks for each traveller's passport number and date of birth, and checks the age matches the one searched.

If TripJack later provides a TripSafe API, replace `book()` in `tripsafe/index.ts` with the API call; the rest of the flow stays the same.
