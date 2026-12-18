import { payglocal } from "./payglocal";
import { razorpay } from "./razorpay";
import { mockGateway } from "./mock";
import type { PaymentGateway } from "./types";

export type PaymentMode = "RAZORPAY" | "PAYGLOCAL" | "MOCK";
export const paymentMode = (): PaymentMode => {
  const m = process.env.PAYMENT_MODE;
  if (m === "razorpay" && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) return "RAZORPAY";
  if (m === "payglocal" && process.env.PAYGLOCAL_MERCHANT_ID) return "PAYGLOCAL";
  return "MOCK";
};
export const gateway = (): PaymentGateway => {
  const m = paymentMode();
  return m === "RAZORPAY" ? razorpay : m === "PAYGLOCAL" ? payglocal : mockGateway;
};
/** The gateway a stored payment was taken with, so refunds and checks go to the right place. */
export const gatewayFor = (provider: string): PaymentGateway | null =>
  provider === "RAZORPAY" ? razorpay : provider === "PAYGLOCAL" ? payglocal : provider === "MOCK" ? mockGateway : null;
export * from "./types";
