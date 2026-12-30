// What each payment provider is called on the site. No secrets and no server code, so client parts may use it.
const NAMES: Record<string, string> = { RAZORPAY: "Razorpay", PHONEPE: "PhonePe", PAYGLOCAL: "PayGlocal" };

/** The name customers know a gateway by. The sandbox stands in for the default one. */
export const gatewayName = (provider: string) => NAMES[provider] ?? "Razorpay";
