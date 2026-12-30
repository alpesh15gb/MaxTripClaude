# PhonePe Payment Gateway (Standard Checkout v2)

Notes from PhonePe's developer pages, read on 30 December 2026. Code: `src/lib/payments/phonepe.ts`.

| | Sandbox | Production |
|---|---|---|
| Token | `https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token` | `https://api.phonepe.com/apis/identity-manager/v1/oauth/token` |
| Everything else | `https://api-preprod.phonepe.com/apis/pg-sandbox` | `https://api.phonepe.com/apis/pg` |

- **Token:** form POST with `client_id`, `client_version`, `client_secret`, `grant_type=client_credentials`. `expires_at` is in
  seconds. Sent as `Authorization: O-Bearer <token>`.
- **Pay:** `POST /checkout/v2/pay`. Amounts are in paise, at least 100. `merchantOrderId` has at most 63 characters.
  `expireAfter` is 300 to 3600 seconds. Answers with `orderId` and the `redirectUrl` to send the customer to.
- **Order status:** `GET /checkout/v2/order/{merchantOrderId}/status`. `state` is PENDING, COMPLETED or FAILED.
- **Refund:** `POST /payments/v2/refund` with `merchantRefundId`, `originalMerchantOrderId` and `amount`. It usually answers
  PENDING; `GET /payments/v2/refund/{merchantRefundId}/status` gives the outcome. One refund of an order at a time, and a failed
  one is sent again under a new number.
- **Webhook:** created in the dashboard with the SHA option. `Authorization` is SHA256(`username:password`). The body isn't signed.
  Events: `checkout.order.completed`, `checkout.order.failed`, `pg.refund.completed`, `pg.refund.failed`. An answer is expected within
  3 to 5 seconds, and events can come twice.

## How it is used here

- Neither the return link nor the webhook body is trusted: both only name an order, which is then read from PhonePe.
- While the customer waits on the booking page, the order is looked up about every 5 seconds, then every 30. The background job
  asks about open payments for 5 days and about open refunds until they finish.
- A refund PhonePe accepted counts as refunded. If it fails later, the payment is opened again and the desk gets an alert.

PhonePe's pages: [Authorization](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/authorization),
[Create payment](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/create-payment),
[Order status](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/order-status),
[Refund](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/refund),
[Webhook](https://developer.phonepe.com/payment-gateway/website-integration/standard-checkout/api-integration/api-reference/webhook),
[UAT checklist](https://developer.phonepe.com/payment-gateway/uat-testing-go-live/uat-checklist).
