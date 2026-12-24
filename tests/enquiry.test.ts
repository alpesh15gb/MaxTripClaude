import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as email from "@/lib/email";
import { allowEnquiry, createEnquiry, detailRows, summarise, tourSchema, visaSchema } from "@/lib/enquiry";
import { addDays, toDay } from "@/lib/format";

const contact = { name: "Asha Rao", email: "Asha@Example.com", phone: "+91 98765 43210", consent: "on" };
const day = toDay(addDays(new Date(), 40));

describe("tour and visa enquiries", () => {
  it("saves a tour enquiry with a reference, cleans the phone and emails the desk and the customer", async () => {
    const send = vi.spyOn(email, "sendMail").mockResolvedValue({ sent: true } as never);
    const r = await createEnquiry({ kind: "TOUR", destination: "Bali", from: "Hyderabad", date: day, nights: "5", adults: "2", children: "1", budget: "₹50,000 – ₹1 lakh", hotel: "4 star", flights: true, ...contact }, {});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ref).toMatch(/^MP[A-Z2-9]{6}$/);
    const row = await db.enquiry.findUniqueOrThrow({ where: { ref: r.ref } });
    expect(row).toMatchObject({ kind: "TOUR", status: "NEW", phone: "9876543210", email: "asha@example.com" });
    expect(row.summary).toContain("Bali · 5 nights");
    expect(row.summary).toContain("2 adults, 1 child");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toBe("asha@example.com");
    expect(row.consentAt).toBeInstanceOf(Date);
    expect(row.consentVersion).toBeTruthy();
    send.mockRestore();
  });

  it("saves nothing without the consent box", async () => {
    const before = await db.enquiry.count();
    const { consent: _c, ...without } = contact;
    const r = await createEnquiry({ kind: "VISA", country: "UAE (Dubai)", purpose: "Tourist", travellers: "1", date: day, ...without }, {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.consent).toMatch(/tick the box/);
    expect(await db.enquiry.count()).toBe(before);
  });

  it("needs a date unless the dates are flexible", () => {
    const base = { kind: "TOUR", destination: "Dubai", nights: 4, adults: 2, children: 0, ...contact };
    expect(tourSchema.safeParse(base).success).toBe(false);
    expect(tourSchema.safeParse({ ...base, flexible: true }).success).toBe(true);
  });

  it("rejects a bad mobile number and names the field", async () => {
    const r = await createEnquiry({ kind: "VISA", country: "UAE (Dubai)", purpose: "Tourist", travellers: "1", ...contact, phone: "12345" }, {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.phone).toMatch(/mobile/);
  });

  it("describes a visa enquiry for the admin page", () => {
    const v = visaSchema.parse({ kind: "VISA", country: "Schengen (Europe)", purpose: "Business", travellers: 2, nationality: "Indian", passport: "expiring", date: day, ...contact });
    expect(summarise(v)).toMatch(/^Schengen \(Europe\) business visa · 2 travellers/);
    expect(detailRows(v)).toContainEqual(["Passport", "Expires within 6 months"]);
  });

  it("limits one visitor to five enquiries an hour", () => {
    const t = Date.now();
    for (let i = 0; i < 5; i++) expect(allowEnquiry("9.9.9.9", t + i)).toBe(true);
    expect(allowEnquiry("9.9.9.9", t + 10)).toBe(false);
    expect(allowEnquiry("9.9.9.9", t + 3600_001)).toBe(true);
  });
});
