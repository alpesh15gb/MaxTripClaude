import { RETENTION_MAX, RETENTION_MIN, retentionDays } from "./retention-days";

/** Checks for the Company and legal details form. Every field is optional; an empty one clears it. */
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
// A company CIN (21 characters) or an LLP's LLPIN (AAA-1234).
export const CIN_RE = /^(?:[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}|[A-Z]{3}-?[0-9]{4})$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{8,17}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type LegalInput = {
  legalName: string;
  address: string;
  gstin: string;
  pan: string;
  cin: string;
  grievanceName: string;
  grievanceTitle: string;
  grievanceEmail: string;
  grievancePhone: string;
  grievanceHours: string;
  travellerIdDays: string;
  enquiryDays: string;
  approved: boolean;
};

export function checkLegal(raw: Record<string, unknown>): { ok: true; data: LegalInput } | { ok: false; errors: Record<string, string> } {
  const str = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "").trim().replace(/\s+/g, " ");
  const code = (k: string) => str(k).replace(/\s/g, "").toUpperCase();
  const data: LegalInput = {
    legalName: str("legalName"),
    address: str("address"),
    gstin: code("gstin"),
    pan: code("pan"),
    cin: code("cin"),
    grievanceName: str("grievanceName"),
    grievanceTitle: str("grievanceTitle"),
    grievanceEmail: str("grievanceEmail").toLowerCase(),
    grievancePhone: str("grievancePhone"),
    grievanceHours: str("grievanceHours"),
    travellerIdDays: str("travellerIdDays"),
    enquiryDays: str("enquiryDays"),
    approved: raw.approved === "on" || raw.approved === "yes" || raw.approved === true,
  };
  const errors: Record<string, string> = {};
  if (data.legalName.length > 120) errors.legalName = "Keep the name under 120 characters";
  if (data.gstin && !GSTIN_RE.test(data.gstin)) errors.gstin = "A GSTIN has 15 characters, e.g. 36ABCDE1234F1Z5";
  if (data.pan && !PAN_RE.test(data.pan)) errors.pan = "A PAN has 10 characters, e.g. ABCDE1234F";
  if (!errors.gstin && !errors.pan && data.gstin && data.pan && data.gstin.slice(2, 12) !== data.pan)
    errors.pan = "This PAN doesn't match the one inside the GSTIN (characters 3 to 12)";
  if (data.cin && !CIN_RE.test(data.cin)) errors.cin = "A CIN has 21 characters (or an LLPIN like AAB-1234)";
  if (data.grievanceName.length > 80) errors.grievanceName = "Keep the name under 80 characters";
  if (data.grievanceEmail && !EMAIL_RE.test(data.grievanceEmail)) errors.grievanceEmail = "Enter a valid email address";
  if (data.address.length > 300) errors.address = "Keep the address under 300 characters";
  if (data.grievanceTitle.length > 80) errors.grievanceTitle = "Keep this under 80 characters";
  if (data.grievancePhone && !PHONE_RE.test(data.grievancePhone)) errors.grievancePhone = "Enter a phone number, e.g. +91 98765 43210";
  if (data.grievanceHours.length > 80) errors.grievanceHours = "Keep this under 80 characters";
  for (const k of ["travellerIdDays", "enquiryDays"] as const)
    if (data[k] && retentionDays(data[k]) === null) errors[k] = `Enter a number of days from ${RETENTION_MIN} to ${RETENTION_MAX}, or leave it empty`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}
