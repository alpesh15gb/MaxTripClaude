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
export interface CallbackResult {
  merchantTxnId: string;
  gid?: string;
  status: GatewayStatus;
  amount?: number;
  method?: string;
  raw?: unknown;
}
export interface PaymentGateway {
  name: "PAYGLOCAL" | "RAZORPAY" | "MOCK";
  initiate(i: InitiateInput): Promise<InitiateResult>;
  verifyCallback(form: FormData): Promise<CallbackResult>;
  status(ref: { gid?: string | null; merchantTxnId: string; statusUrl?: string | null }): Promise<{ status: GatewayStatus; raw?: unknown }>;
  refund(gid: string, amount?: number): Promise<{ ok: boolean; raw?: unknown }>;
  /** Gateways whose webhooks are signed over the raw body (Razorpay). Null = event to ignore. */
  verifyWebhook?(rawBody: string, headers: Headers): Promise<CallbackResult | null>;
}
