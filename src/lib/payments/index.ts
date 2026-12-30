import { payglocal } from "./payglocal";
import { phonepe } from "./phonepe";
import { razorpay } from "./razorpay";
import { mockGateway } from "./mock";
import { paymentMode } from "./real-money";
import type { PaymentGateway } from "./types";

export { modeProblem, paidButNotReal, paymentMode, supplierIsLive, testPayment, type PaymentMode } from "./real-money";
export const gateway = (): PaymentGateway => {
  const m = paymentMode();
  if (m === "UNAVAILABLE") throw new Error("Payments are not set up: check PAYMENT_MODE and the gateway keys");
  return m === "RAZORPAY" ? razorpay : m === "PHONEPE" ? phonepe : m === "PAYGLOCAL" ? payglocal : mockGateway;
};
/** The gateway a stored payment was taken with, so refunds and checks go to the right place. */
export const gatewayFor = (provider: string): PaymentGateway | null =>
  provider === "RAZORPAY" ? razorpay : provider === "PHONEPE" ? phonepe : provider === "PAYGLOCAL" ? payglocal : provider === "MOCK" ? mockGateway : null;
export * from "./types";
