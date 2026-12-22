import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// What admins change is recorded, and the admin pages let the database do the counting and sorting.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { GET as health } from "@/app/api/health/route";
import { saveBillingAction } from "@/lib/admin/actions/corporates";
import { togglePromoAction } from "@/lib/admin/actions/promos";
import { saveBrandAction } from "@/lib/admin/actions/settings";
import { changes } from "@/lib/admin/audit";
import { funnelOf, journeyCounts, sumOf } from "@/lib/admin/queries";
import { createSession } from "@/lib/auth";
import { withTls } from "@/lib/email";
import { db } from "@/lib/db";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const last = () => db.adminAudit.findFirstOrThrow({ orderBy: { at: "desc" } });

beforeAll(async () => {
  const admin = await db.user.create({ data: { email: "records-admin@maxtravel.test", name: "Records", role: "ADMIN" } });
  await createSession(admin, { mfa: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("records of admin changes", () => {
  it("lists only what changed", () => {
    expect(changes({ a: 1, b: null }, { a: 2, b: "" })).toBe("a: 1 → 2");
    expect(changes(null, { a: 1 })).toBe("a: 1");
  });

  it("keeps who changed a credit limit, a promo and the support contact, with the old value", async () => {
    const c = await db.company.create({ data: { name: "Audited", contactEmail: "a@a.test", status: "ACTIVE", billingMode: "CREDIT", creditLimit: 1000 } });
    expect((await saveBillingAction(null, fd({ id: c.id, billingMode: "CREDIT", creditLimit: "5000" })))?.ok).toBe(true);
    expect(await last()).toMatchObject({ actorEmail: "records-admin@maxtravel.test", action: "company-billing", detail: expect.stringContaining("creditLimit: 1000 → 5000") });
    const p = await db.promoCode.create({ data: { code: "AUDITED", title: "A", discountType: "FLAT", value: 1, products: "FLIGHT", channel: "ALL", validFrom: new Date(0) } });
    await togglePromoAction(null, fd({ id: p.id, active: "0" }));
    expect(await last()).toMatchObject({ action: "promo-switch", detail: "Promo AUDITED: active: false" });
    await saveBrandAction(null, fd({ supportPhone: "+91 70950 18018", supportEmail: "help@a.test" }));
    expect((await last()).detail).toContain("brand.supportEmail");
  });
});

it("counts journeys per stage in the database", async () => {
  const start = new Date("2001-01-01");
  const row = (stage: string, completed: boolean, itemPrice: number) => ({ sid: `s${Math.random()}`, product: "CAB", stage, completed, itemPrice, startedAt: start });
  await db.funnelSession.createMany({ data: [row("SEARCH", false, 0), row("SELECT", false, 100), row("SELECT", false, 50), row("COMPLETED", true, 10)] });
  const rows = await journeyCounts({ startedAt: start });
  expect(sumOf(rows)).toBe(4);
  expect(rows.find((r) => r.stage === "SELECT")).toMatchObject({ n: 2, value: 150 });
  expect(funnelOf(rows).map((f) => f.count)).toEqual([4, 3, 3, 1, 1, 1]);
});

it("asks for an encrypted connection to any mail server but this machine", () => {
  expect(withTls("smtp://u:p@mail.example.com:587")).toBe("smtp://u:p@mail.example.com:587?requireTLS=true");
  for (const u of ["smtps://mail.example.com", "smtp://localhost:25", "smtp://relay.internal?requireTLS=false"]) expect(withTls(u)).toBe(u);
});

it("tells the deploy script whether checkout is open", async () => {
  const state = async (env: Record<string, string>) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    return (await (await health()).json()).checkout;
  };
  expect(await state({})).toBe("test");
  expect(await state({ SUPPLIER_MODE: "tripjack", TRIPJACK_BASE_URL: "https://api.tripjack.com" })).toBe("closed");
  expect(await state({ PAYMENT_MODE: "razorpay", RAZORPAY_KEY_ID: "rzp_live_x", RAZORPAY_KEY_SECRET: "s" })).toBe("open");
});
