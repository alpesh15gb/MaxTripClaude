// Live TripSafe through TripJack's insurance API (see ./api.ts). Plans and prices come from
// TripSafe itself; the policy is bought from the TripJack wallet after the customer has paid.
import { addDays, toDay } from "@/lib/format";
import { SupplierError } from "../types";
import type { BookRequest, BookResult, InsurancePlan, InsuranceSearch } from "../types";
import { tripjackPayUserId } from "../tripjack/account";
import { bookTripsafe, searchTripsafe, tripsafeDetail, type TsBookingDetail, type TsPlan, type TsSearch } from "./api";
import { destinationCountries, NOT_INSURED } from "./countries";
import { PRODUCT } from "./plans";

/** A date of birth that makes the traveller exactly `age` on the start date (prices go by age). */
export function dobForAge(age: number, startDate: string) {
  const d = new Date(`${startDate}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - age);
  return toDay(addDays(d, -2));
}

function tripFor(q: InsuranceSearch, dobs: string[]): TsSearch {
  if (q.tripType === "DOMESTIC") return { startDate: q.startDate, endDate: q.endDate, travellerDobs: dobs, destinations: [{ key: "IN", type: "COUNTRY" }], journeyType: "DOMESTIC", funnelType: "EMBEDDED" };
  const codes = destinationCountries(q.destination).filter((c) => c !== "IN");
  if (!codes.length) throw new SupplierError("Enter the country you're visiting, for example United Arab Emirates or Thailand.", "DESTINATION");
  if (codes.some((c) => NOT_INSURED.has(c))) throw new SupplierError("Travel insurance isn't available for this destination.", "NOT_COVERED");
  return { startDate: q.startDate, endDate: q.endDate, travellerDobs: dobs, destinations: codes.map((key) => ({ key, type: "COUNTRY" })), journeyType: "INTERNATIONAL", funnelType: "EMBEDDED" };
}

const amount = (s?: string) => Number((s ?? "").replace(/[^\d.]/g, "")) || 0;

export function toPlan(p: TsPlan, i: number): InsurancePlan {
  const benefits = p.productBenefits ?? [];
  const covered = benefits.filter((b) => b.sumInsured);
  const main = covered.find((b) => /medical|hospital/i.test(b.name)) ?? covered[0];
  return {
    id: p.productId,
    insurer: p.insuranceProvider || "TripSafe",
    product: PRODUCT,
    name: p.productName || "TripSafe",
    sumInsured: amount(main?.sumInsured),
    sumInsuredLabel: main?.sumInsured,
    premium: Math.round(p.fareDetails.totalFare * 100) / 100,
    highlights: benefits.filter((b) => b.visibility === "BANNER").map((b) => b.name).slice(0, 4),
    covers: covered.slice(0, 12).map((b) => ({ label: b.name, amount: b.sumInsured! })),
    recommended: i === 0,
  };
}

export async function quoteLive(q: InsuranceSearch): Promise<InsurancePlan[]> {
  if (!q.ages.length || q.ages.some((a) => !Number.isFinite(a) || a < 0)) throw new SupplierError("Enter the age of every traveller.", "AGES");
  if (q.ages.some((a) => a > 70)) throw new SupplierError("Travel insurance is available for travellers up to 70 years old.", "NOT_COVERED");
  const res = await searchTripsafe(tripFor(q, q.ages.map((a) => dobForAge(a, q.startDate))));
  const plans = res.productInfo.filter((p) => p.fareDetails?.totalFare > 0).map(toPlan);
  if (!plans.length) throw new SupplierError("No insurance plan is available for this trip.", "NOT_COVERED");
  // One plan is marked as the pick: Classic Super if TripSafe offers it, else the first.
  const pick = plans.findIndex((p) => /classic\s*super/i.test(p.name));
  if (pick > 0) plans.forEach((p, i) => (p.recommended = i === pick));
  return plans;
}

const title = (t: string) => t.replace(/\./g, "").toUpperCase();
const gender = (t: { title: string; gender?: string }) => (t.gender ? (/^f/i.test(t.gender) ? "Female" : "Male") : /^(mr|master)$/i.test(t.title.replace(/\./g, "")) ? "Male" : "Female");

export async function bookLive(req: BookRequest): Promise<BookResult> {
  const payUserId = tripjackPayUserId();
  // Without a wallet user, keep the earlier flow: staff buy the policy on TripJack and record it.
  if (!payUserId) return { ok: true, supplierRef: req.supplierRef, status: "PENDING", message: "Your TripSafe policy is being issued", staffNote: "No TripJack wallet user is set, so the policy has to be bought on TripJack by hand." };
  const search = req.extra?.search as InsuranceSearch | undefined;
  const plan = req.extra?.plan as InsurancePlan | undefined;
  if (!search || !plan) throw new SupplierError("This insurance booking is missing its plan. Please search again.", "PLAN_MISSING");
  const dobs = req.travellers.map((t) => t.dob ?? "");
  if (dobs.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) throw new SupplierError("A date of birth is missing for the policy.", "DOB");
  // The searchId expires, and the price must still be the one the customer paid for.
  const fresh = await searchTripsafe(tripFor(search, dobs));
  const p = fresh.productInfo.find((x) => x.productId === plan.id);
  if (!p) throw new SupplierError("This insurance plan is no longer available.", "PLAN_GONE");
  if (p.fareDetails.totalFare > plan.premium + 1) throw new SupplierError("The insurance price changed for these travellers' ages.", "PRICE_CHANGED");
  const phone = req.contact.phone.replace(/\D/g, "").slice(-10);
  const booked = await bookTripsafe({
    searchId: fresh.searchId,
    productId: p.productId,
    travellerInfos: req.travellers.map((t, i) => ({
      id: i + 1,
      dob: dobs[i],
      title: title(t.title),
      firstName: t.firstName,
      lastName: t.lastName,
      emailId: req.contact.email,
      contactNumber: phone,
      gender: gender(t),
      isInsuranceOpted: true,
      ...(t.passportNo ? { passportNumber: t.passportNo } : {}),
      ...(t.nationality && /^[A-Z]{2}$/i.test(t.nationality) ? { passportNationality: t.nationality.toUpperCase() } : {}),
    })),
    deliveryInfo: { emails: [req.contact.email], contacts: [phone] },
    paymentOptions: { payUserId, paymentMedium: "WALLET" },
  });
  if (booked.paymentResult && /fail/i.test(booked.paymentResult.status)) throw new SupplierError("The policy couldn't be paid for from the supplier wallet.", booked.paymentResult.errorCode || "WALLET");
  const detail = await tripsafeDetail(booked.bookingId).catch(() => null);
  const res = readPolicy(booked.bookingId, detail?.status ?? booked.status, detail);
  if (res.status === "FAILED" || (detail?.status ?? booked.status).toUpperCase() === "UNCONFIRMED") throw new SupplierError("TripSafe couldn't issue the policy.", "POLICY_FAILED");
  return res;
}

function readPolicy(bookingId: string, raw: string, detail: TsBookingDetail | null): BookResult {
  const status = String(raw ?? "").toUpperCase();
  if (["FAILED", "ABORTED", "PAYMENT_FAILED", "CANCELLED"].includes(status)) return { ok: false, supplierRef: bookingId, status: "FAILED", message: `TripSafe reports the policy as ${status.toLowerCase().replace(/_/g, " ")}` };
  const policies = (detail?.productInfo?.insuranceTravellerInfos ?? []).map((t) => t.policyId).filter(Boolean);
  if (status === "SUCCESS") return { ok: true, supplierRef: bookingId, status: "CONFIRMED", confirmationNo: policies.join(", ") || bookingId };
  return { ok: true, supplierRef: bookingId, status: "PENDING", message: "Your TripSafe policy is being issued" };
}

/** Asks TripSafe again about a policy that was still being issued. */
export async function policyStatus(bookingId: string): Promise<BookResult> {
  const d = await tripsafeDetail(bookingId);
  return readPolicy(bookingId, d.status, d);
}
