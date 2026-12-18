import "server-only";
import { BRAND } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";

/** Business details printed on the policy pages. The registered name and tax numbers come from the
 * environment because they aren't public; until they are set the pages use the trading name only. */
export async function sellerDetails() {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const email = s["brand.supportEmail"] ?? BRAND.email;
  return {
    tradingName: BRAND.name,
    legalName: process.env.SELLER_LEGAL_NAME?.trim() || BRAND.name,
    gstin: process.env.SELLER_GSTIN?.trim() || null,
    cin: process.env.SELLER_CIN?.trim() || null,
    address: BRAND.address.join(", "),
    phone: s["brand.supportPhone"] ?? BRAND.phone,
    email,
    hours: BRAND.hours,
    grievanceName: process.env.GRIEVANCE_OFFICER?.trim() || null,
    grievanceEmail: process.env.GRIEVANCE_EMAIL?.trim() || email,
    settings: s,
  };
}

/** Policy pages show a "draft" note until the owner has reviewed them and sets LEGAL_PAGES_APPROVED=yes. */
export const legalApproved = () => process.env.LEGAL_PAGES_APPROVED === "yes";

export const LEGAL_UPDATED = "18 December 2026";

export const LEGAL_PAGES = [
  ["Terms of use", "/terms"],
  ["Privacy policy", "/privacy"],
  ["Cancellation and refunds", "/refund-policy"],
  ["Ticket delivery", "/shipping-policy"],
  ["Fees and charges", "/fees"],
] as const;
