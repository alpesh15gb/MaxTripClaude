import "server-only";
import { BRAND } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";

/** Settings keys the admin fills in under Settings > Company and legal details. */
export const LEGAL_KEYS = {
  legalName: "legal.name",
  gstin: "legal.gstin",
  pan: "legal.pan",
  cin: "legal.cin",
  grievanceName: "legal.grievanceName",
  grievanceEmail: "legal.grievanceEmail",
  address: "legal.address",
  grievanceTitle: "legal.grievanceTitle",
  grievancePhone: "legal.grievancePhone",
  grievanceHours: "legal.grievanceHours",
  approved: "legal.pagesApproved",
} as const;

const ENV_FALLBACK: Record<keyof typeof LEGAL_KEYS, string> = {
  legalName: "SELLER_LEGAL_NAME",
  gstin: "SELLER_GSTIN",
  pan: "SELLER_PAN",
  cin: "SELLER_CIN",
  grievanceName: "GRIEVANCE_OFFICER",
  grievanceEmail: "GRIEVANCE_EMAIL",
  address: "SELLER_ADDRESS",
  grievanceTitle: "GRIEVANCE_TITLE",
  grievancePhone: "GRIEVANCE_PHONE",
  grievanceHours: "GRIEVANCE_HOURS",
  approved: "LEGAL_PAGES_APPROVED",
};

/** What the admin saved, or else what extra.env sets, or null. Pure, so tests can call it. */
export function legalFrom(s: Record<string, string | undefined>, env: Record<string, string | undefined> = process.env) {
  const pick = (k: keyof typeof LEGAL_KEYS) => s[LEGAL_KEYS[k]]?.trim() || env[ENV_FALLBACK[k]]?.trim() || null;
  const upper = (v: string | null) => v?.toUpperCase() ?? null;
  return {
    legalName: pick("legalName"),
    gstin: upper(pick("gstin")),
    pan: upper(pick("pan")),
    cin: upper(pick("cin")),
    grievanceName: pick("grievanceName"),
    grievanceEmail: pick("grievanceEmail"),
    address: pick("address"),
    grievanceTitle: pick("grievanceTitle"),
    grievancePhone: pick("grievancePhone"),
    grievanceHours: pick("grievanceHours"),
    approved: pick("approved") === "yes",
  };
}

/** Business details printed on the policy pages, invoices and footer. The registered name and tax
 * numbers are entered in admin Settings (or extra.env); until then the pages use the trading name only. */
export async function sellerDetails() {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  const l = legalFrom(s);
  const email = s["brand.supportEmail"] ?? BRAND.email;
  const phone = s["brand.supportPhone"] ?? BRAND.phone;
  return {
    tradingName: BRAND.name,
    legalName: l.legalName || BRAND.name,
    gstin: l.gstin,
    pan: l.pan,
    cin: l.cin,
    address: BRAND.address.join(", "),
    /** The registered office, when it was entered and isn't the shop address above. */
    registeredAddress: l.address,
    phone,
    email,
    hours: BRAND.hours,
    grievanceName: l.grievanceName,
    grievanceTitle: l.grievanceTitle || "Grievance officer",
    grievanceEmail: l.grievanceEmail || email,
    grievancePhone: l.grievancePhone || phone,
    grievanceHours: l.grievanceHours || BRAND.hours,
    approved: l.approved,
    settings: s,
  };
}

/** Policy pages show a "draft" note until the owner ticks "approved" in admin Settings (or sets LEGAL_PAGES_APPROVED=yes). */
export async function legalApproved() {
  const s = await getSettings().catch(() => ({}) as Record<string, string>);
  return legalFrom(s).approved;
}

export { LEGAL_UPDATED } from "./version";

export const LEGAL_PAGES = [
  ["Terms of use", "/terms"],
  ["Privacy policy", "/privacy"],
  ["Cancellation and refunds", "/refund-policy"],
  ["Ticket delivery", "/shipping-policy"],
  ["Pricing and fees", "/fees"],
] as const;
