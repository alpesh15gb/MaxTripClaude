export type GatewayStatus = "SUCCESS" | "PENDING" | "FAILED" | "REFUNDED";

export interface InitiateInput {
  merchantTxnId: string;
  amount: number;
  customer: { name: string; email: string; phone: string };
  callbackUrl: string;
  riskData?: Record<string, unknown>;
  description: string;
}
export interface InitiateResult {
  redirectUrl: string;
  gid?: string;
  statusUrl?: string;
  raw?: unknown;
}
/**
 * A callback or webhook that can never be accepted: bad signature, unreadable content, an order that
 * isn't ours. Asking again won't help, unlike a network or database error.
 */
export class RejectedCallback extends Error {}

export interface CallbackResult {
  /** The gateway that vouches for this result. It must be the one the payment was started with. */
  provider: "PAYGLOCAL" | "RAZORPAY" | "PHONEPE" | "MOCK";
  merchantTxnId: string;
  gid?: string;
  status: GatewayStatus;
  amount?: number;
  currency?: string;
  method?: string;
  raw?: unknown;
}
export interface PaymentGateway {
  name: "PAYGLOCAL" | "RAZORPAY" | "PHONEPE" | "MOCK";
  initiate(i: InitiateInput): Promise<InitiateResult>;
  verifyCallback(form: FormData): Promise<CallbackResult>;
  status(ref: { gid?: string | null; merchantTxnId: string; statusUrl?: string | null }): Promise<{ status: GatewayStatus; amount?: number; currency?: string; method?: string; raw?: unknown }>;
  /** ok: false means the gateway refused and nothing was sent. A thrown error means the outcome is unknown. */
  refund(gid: string, amount?: number): Promise<{ ok: boolean; raw?: unknown }>;
  /** Gateways whose webhooks are signed over the raw body (Razorpay). Null = event to ignore. */
  verifyWebhook?(rawBody: string, headers: Headers): Promise<CallbackResult | null>;
}
