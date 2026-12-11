import { payglocal } from "./payglocal";
import { mockGateway } from "./mock";
import type { PaymentGateway } from "./types";

export const paymentMode = () => (process.env.PAYMENT_MODE === "payglocal" && process.env.PAYGLOCAL_MERCHANT_ID ? "PAYGLOCAL" : "MOCK");
export const gateway = (): PaymentGateway => (paymentMode() === "PAYGLOCAL" ? payglocal : mockGateway);
export * from "./types";
