/* Seeds demo data: admin, customers, a corporate client, markup rules, promo codes,
   ~90 historical bookings and abandoned shopping journeys so every screen has realistic content. */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { mockFlights } from "../src/lib/providers/mock/flights";
import { mockHotels } from "../src/lib/providers/mock/hotels";
import { mockCabs } from "../src/lib/providers/mock/cabs-insurance";
import { DEFAULT_RATE_CARD, tripsafePlans } from "../src/lib/providers/tripsafe/plans";
import { CITIES, isDomestic } from "../src/lib/providers/mock/data";
import { computeTotal } from "../src/lib/pricing/engine";
import { rng, pick, between } from "../src/lib/providers/mock/rng";
import { toDay, addDays, fmtDate, nightsBetween } from "../src/lib/format";

const db = new PrismaClient();
const r = rng("maxtravel-seed-v1");
const REF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ref = () => "MT" + Array.from({ length: 8 }, () => REF[Math.floor(r() * REF.length)]).join("");
const FIRST = ["Aarav", "Vivaan", "Aditya", "Ananya", "Diya", "Ishaan", "Kabir", "Meera", "Riya", "Rohan", "Saanvi", "Arjun", "Neha", "Karan", "Pooja", "Siddharth", "Tanvi", "Varun", "Zara", "Nikhil"];
const LAST = ["Sharma", "Patel", "Iyer", "Reddy", "Nair", "Gupta", "Mehta", "Kapoor", "Singh", "Das", "Joshi", "Rao", "Banerjee", "Menon", "Shah"];

// The demo passwords are in the README of a public repository, so they are only used with a local SQLite
// file (or with SEED_DEMO_PASSWORDS=1). Any other database counts as live, whatever NODE_ENV says: it needs
// SEED_PASSWORD, which is never printed.
const LOCAL = (process.env.DATABASE_URL ?? "file:").startsWith("file:") || process.env.SEED_DEMO_PASSWORDS === "1";
const LIVE = !LOCAL || process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
const generated = process.env.SEED_PASSWORD ?? "";
const demoPassword = (published: string) => (LIVE ? generated : published);

/** This script deletes everything before it loads the demo data, so a live site has to insist. */
async function refuseOnLive() {
  if (!LIVE) {
    // Demo data may be loaded again over demo data, but not over accounts somebody made.
    const others = await db.user.count({ where: { NOT: [{ email: { endsWith: "@maxtravel.in" } }, { email: { endsWith: ".test" } }, { email: { endsWith: "@example.com" } }] } });
    if (others > 0 && process.env.FORCE_SEED !== "1") throw new Error(`Not seeding: this database has ${others} accounts that aren't demo data, and the seed would delete everything in it. Set FORCE_SEED=1 to wipe it.`);
    return;
  }
  if (process.env.ALLOW_SEED !== "true") throw new Error("Not seeding: this is a production environment. The seed deletes all data and creates demo logins. Set ALLOW_SEED=true if that is really what you want.");
  if (generated.length < 12) throw new Error("Set SEED_PASSWORD to a password of at least 12 characters for the demo logins. It is not printed, because build logs are kept.");
  const users = await db.user.count();
  if (users > 0 && process.env.FORCE_SEED !== "1") throw new Error(`Not seeding: this database already has ${users} users, and the seed would delete everything in it. Set FORCE_SEED=1 as well to wipe it.`);
}

async function main() {
  await refuseOnLive();
  console.log("Resetting data…");
  await db.funnelEvent.deleteMany();
  await db.funnelSession.deleteMany();
  await db.gatewayRefund.deleteMany();
  await db.payment.deleteMany();
  await db.walletTxn.deleteMany();
  await db.booking.deleteMany();
  await db.markupRule.deleteMany();
  await db.promoCode.deleteMany();
  await db.travelPolicy.deleteMany();
  await db.user.updateMany({ data: { approverId: null } });
  await db.user.deleteMany();
  await db.company.deleteMany();
  await db.setting.deleteMany();

  const pw = (p: string) => bcrypt.hashSync(p, 10);

  await db.user.create({ data: { email: "admin@maxtravel.in", name: "Priya Admin", role: "ADMIN", passwordHash: pw(demoPassword("Admin@123")) } });
  const demo = await db.user.create({ data: { email: "demo@maxtravel.in", name: "Rahul Verma", phone: "9876543210", role: "CUSTOMER", passwordHash: pw(demoPassword("Demo@123")) } });

  // Corporate client
  const acme = await db.company.create({
    data: {
      name: "Acme Technologies",
      legalName: "Acme Technologies Private Limited",
      gstin: "29AABCA1234F1Z5",
      pan: "AABCA1234F",
      address: "4th Floor, Prestige Tech Park, Outer Ring Road",
      city: "Bengaluru",
      state: "Karnataka",
      contactEmail: "travel@acme.test",
      contactPhone: "9845012345",
      status: "ACTIVE",
      billingMode: "WALLET",
      walletBalance: 0,
      creditLimit: 0,
    },
  });
  await db.travelPolicy.create({ data: { companyId: acme.id, maxCabin: "ECONOMY", maxFlightFare: 12000, maxHotelPerNight: 7500, maxHotelStars: 4, minAdvanceDays: 3, approvalMode: "OUT_OF_POLICY", allowedCabTypes: "HATCHBACK,SEDAN,SUV" } });
  const corpAdmin = await db.user.create({ data: { email: "travel@acme.test", name: "Sneha Kulkarni", role: "CORP_ADMIN", companyId: acme.id, employeeCode: "ACM001", department: "Administration", costCenter: "ADM-100", phone: "9845012345", passwordHash: pw(demoPassword("Corp@123")) } });
  const approver = await db.user.create({ data: { email: "manager@acme.test", name: "Vikram Rao", role: "CORP_APPROVER", companyId: acme.id, employeeCode: "ACM014", department: "Engineering", costCenter: "ENG-200", phone: "9845098765", passwordHash: pw(demoPassword("Corp@123")) } });
  const depts = ["Engineering", "Sales", "Marketing", "Finance", "Customer Success"];
  const emps = [];
  for (let i = 0; i < 9; i++) {
    const f = FIRST[(i * 3) % FIRST.length];
    const l = LAST[(i * 5) % LAST.length];
    emps.push(
      await db.user.create({
        data: {
          email: i === 0 ? "employee@acme.test" : `${f.toLowerCase()}.${l.toLowerCase()}@acme.test`,
          name: `${f} ${l}`,
          role: "CORP_TRAVELLER",
          companyId: acme.id,
          employeeCode: `ACM${String(20 + i).padStart(3, "0")}`,
          department: depts[i % depts.length],
          costCenter: `${depts[i % depts.length].slice(0, 3).toUpperCase()}-${200 + i * 10}`,
          approverId: approver.id,
          phone: `98${between(r, 10000000, 99999999)}`,
          passwordHash: pw(demoPassword("Corp@123")),
        },
      }),
    );
  }
  const globex = await db.company.create({
    data: { name: "Globex Logistics", legalName: "Globex Logistics LLP", gstin: "27AAJFG5678K1Z2", city: "Mumbai", state: "Maharashtra", contactEmail: "admin@globex.test", contactPhone: "9820011223", status: "PENDING", billingMode: "CREDIT", creditLimit: 0 },
  });
  await db.travelPolicy.create({ data: { companyId: globex.id } });
  await db.user.create({ data: { email: "admin@globex.test", name: "Farhan Qureshi", role: "CORP_ADMIN", companyId: globex.id, passwordHash: pw(demoPassword("Corp@123")) } });

  // Wallet ledger events, written in date order after bookings are generated
  const ledger: { at: Date; type: "CREDIT" | "DEBIT" | "REFUND"; amount: number; note: string; bookingId?: string }[] = [
    { at: addDays(new Date(), -92), type: "CREDIT", amount: 400000, note: "Opening top-up (NEFT ref UTR-AXIS-118842)" },
    { at: addDays(new Date(), -12), type: "CREDIT", amount: 250000, note: "Top-up (RTGS ref UTR-HDFC-550137)" },
  ];
  let pendingLeft = 3;

  // Markup rules
  const rules = [
    { name: "Domestic flights", product: "FLIGHT", domestic: true, markupType: "PERCENT", value: 3, minAmount: 99, maxAmount: 1500 },
    { name: "International flights", product: "FLIGHT", domestic: false, markupType: "PERCENT", value: 4, minAmount: 299, maxAmount: 5000 },
    { name: "IndiGo DEL–BOM promo route", product: "FLIGHT", airline: "6E", origin: "DEL", destination: "BOM", markupType: "FLAT", value: 149, priority: 5 },
    { name: "Business & First", product: "FLIGHT", cabin: "BUSINESS", markupType: "PERCENT", value: 5, maxAmount: 8000 },
    { name: "Hotels (all)", product: "HOTEL", markupType: "PERCENT", value: 8 },
    { name: "Luxury hotels 5★", product: "HOTEL", minStars: 5, markupType: "PERCENT", value: 10 },
    { name: "Goa hotels peak season", product: "HOTEL", city: "GOA", markupType: "PERCENT", value: 12, priority: 2 },
    { name: "Cabs", product: "CAB", markupType: "PERCENT", value: 10, minAmount: 49 },
    { name: "Travel insurance", product: "INSURANCE", markupType: "PERCENT", value: 15 },
    { name: "Acme corporate flights", product: "FLIGHT", channel: "CORPORATE", companyId: acme.id, markupType: "PERCENT", value: 1.5, priority: 10 },
    { name: "Acme corporate hotels", product: "HOTEL", channel: "CORPORATE", companyId: acme.id, markupType: "PERCENT", value: 4, priority: 10 },
  ];
  const ruleId: Record<string, string> = {};
  for (const x of rules) ruleId[x.name] = (await db.markupRule.create({ data: x as never })).id;

  // Promo codes
  const promos = [
    { code: "MAXFIRST", title: "12% off your first booking", description: "Up to ₹1,500 off on your first MaxTravel booking.", discountType: "PERCENT", value: 12, maxDiscount: 1500, firstBookingOnly: true, usageLimit: 5000, usedCount: 812 },
    { code: "FLYMAX", title: "Flat ₹600 off flights", description: "On flight bookings above ₹5,000.", discountType: "FLAT", value: 600, minOrder: 5000, products: "FLIGHT", perUserLimit: 3, usedCount: 1290 },
    { code: "STAYMORE", title: "15% off hotels", description: "Up to ₹2,500 off on hotel stays of ₹4,000 or more.", discountType: "PERCENT", value: 15, maxDiscount: 2500, minOrder: 4000, products: "HOTEL", perUserLimit: 2, usedCount: 433 },
    { code: "CABRIDE", title: "₹100 off cabs", description: "On any cab booking above ₹800.", discountType: "FLAT", value: 100, minOrder: 800, products: "CAB", perUserLimit: 5, usedCount: 216 },
    { code: "SAFETRIP", title: "20% off insurance", description: "Travel insured for less.", discountType: "PERCENT", value: 20, maxDiscount: 500, products: "INSURANCE", perUserLimit: 2, usedCount: 98 },
    { code: "CORPSAVE", title: "Corporate: 5% off hotels", description: "For corporate accounts only.", discountType: "PERCENT", value: 5, maxDiscount: 2000, products: "HOTEL", channel: "CORPORATE", perUserLimit: 50, showOnSite: false, usedCount: 37 },
    { code: "DIWALI25", title: "Festive sale", description: "Expired festive offer.", discountType: "PERCENT", value: 25, maxDiscount: 3000, validTo: addDays(new Date(), -20), active: true, usedCount: 3021, usageLimit: 3021 },
  ];
  for (const p of promos) await db.promoCode.create({ data: p as never });

  // Settings
  for (const [key, value] of Object.entries({ "fee.FLIGHT": "199", "fee.HOTEL": "149", "fee.CAB": "49", "fee.INSURANCE": "0", "gst.rate": "18" })) {
    await db.setting.create({ data: { key, value } });
  }

  // Historical bookings
  console.log("Generating bookings…");
  const customers = [demo];
  for (let i = 0; i < 14; i++) {
    const f = pick(r, FIRST);
    const l = pick(r, LAST);
    customers.push(await db.user.create({ data: { email: `${f.toLowerCase()}.${l.toLowerCase()}${i}@example.com`, name: `${f} ${l}`, phone: `9${between(r, 100000000, 999999999)}`, role: "CUSTOMER" } }));
  }
  const routes = [["DEL", "BOM"], ["BOM", "BLR"], ["BLR", "DEL"], ["HYD", "GOI"], ["DEL", "GOX"], ["MAA", "DEL"], ["CCU", "BLR"], ["BOM", "DXB"], ["DEL", "SIN"], ["BLR", "BKK"], ["DEL", "JAI"], ["PNQ", "DEL"]];
  const statuses = ["CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "CANCELLED", "PAYMENT_FAILED", "FAILED"];
  let invoice = 1;
  for (let i = 0; i < 150; i++) {
    const daysAgo = Math.floor(Math.pow(r(), 1.35) * 88);
    const createdAt = new Date(Date.now() - daysAgo * 86400000 - between(r, 0, 86000) * 1000);
    const corp = r() < 0.28;
    const cust = corp ? pick(r, [...emps, corpAdmin]) : pick(r, customers);
    const kind = pick(r, ["FLIGHT", "FLIGHT", "FLIGHT", "HOTEL", "HOTEL", "CAB", "INSURANCE"]);
    let status = pick(r, statuses);
    if (corp && pendingLeft > 0 && daysAgo <= 3) {
      status = "PENDING_APPROVAL";
      pendingLeft--;
    }
    // Travel always falls after the booking was made; trips waiting for approval are still ahead.
    const travel =
      status === "PENDING_APPROVAL"
        ? addDays(new Date(), kind === "HOTEL" ? between(r, 6, 20) : 1)
        : addDays(createdAt, between(r, 1, 55));
    const aheadDays = Math.max(0, Math.round((travel.getTime() - createdAt.getTime()) / 86400000));
    let title = "", subtitle = "", net = 0, itinerary: unknown = {}, travellers: unknown[] = [], extra: Record<string, unknown> = {};
    const tName = cust.name.split(" ");
    const t0 = { title: "Mr", firstName: tName[0], lastName: tName.slice(1).join(" ") || "Kumar", type: "ADULT" };
    if (kind === "FLIGHT") {
      const [from, to] = pick(r, routes);
      const search = { from, to, date: toDay(travel), pax: { adults: between(r, 1, 2), children: 0, infants: 0 }, cabin: (r() < 0.08 ? "BUSINESS" : "ECONOMY") as "ECONOMY" | "BUSINESS", };
      const res = await mockFlights.search(search);
      const opt = res.onward[between(r, 0, Math.min(6, res.onward.length - 1))];
      const fare = opt.fares[0];
      net = fare.total;
      title = `${from} → ${to}`;
      subtitle = `${fmtDate(search.date)} · ${opt.segments[0].airlineName} · ${search.pax.adults} traveller${search.pax.adults > 1 ? "s" : ""}`;
      itinerary = { kind: "FLIGHT", search, option: opt, fare, priceIds: [fare.id], addons: { baggage: [], meals: [] }, requires: { passport: !isDomestic(from, to), dob: false, gst: false } };
      travellers = Array.from({ length: search.pax.adults }, (_, k) => (k ? { title: "Ms", firstName: pick(r, FIRST), lastName: t0.lastName, type: "ADULT" } : t0));
      extra = { pnr: Array.from({ length: 6 }, () => REF[Math.floor(r() * REF.length)]).join("") };
    } else if (kind === "HOTEL") {
      const city = pick(r, CITIES.filter((c) => c.popular));
      const nights = between(r, 1, 4);
      const search = { city: city.code, checkIn: toDay(travel), checkOut: toDay(addDays(travel, nights)), rooms: [{ adults: 2, children: 0 }] };
      const list = await mockHotels.search(search);
      const h = list[between(r, 0, list.length - 1)];
      const d = await mockHotels.detail(h.id, search);
      const room = d!.rooms[0];
      net = room.total;
      title = h.name;
      subtitle = `${city.name} · ${fmtDate(search.checkIn)} – ${fmtDate(search.checkOut)} · ${nightsBetween(search.checkIn, search.checkOut)} nights · 2 guests`;
      itinerary = { kind: "HOTEL", search, hotel: h, room, cancellation: "Free cancellation until 24 hours before check-in.", nights };
      travellers = [t0];
      extra = { stars: h.stars, city: city.code, pnr: `HC${between(r, 10000000, 99999999)}` };
    } else if (kind === "CAB") {
      const search = { tripType: "AIRPORT" as const, from: pick(r, ["Bengaluru Airport (BLR)", "Mumbai Airport (BOM)", "Delhi Airport T3 (DEL)"]), to: pick(r, ["Koramangala", "Bandra West", "Connaught Place"]), date: toDay(travel), time: "09:30" };
      const cabsList = await mockCabs.search(search);
      const cab = cabsList[between(r, 0, 2)];
      net = cab.total;
      title = `${search.from} → ${search.to}`;
      subtitle = `${cab.model} · ${fmtDate(search.date)}, ${search.time}`;
      itinerary = { kind: "CAB", search, cab };
      travellers = [t0];
      extra = { pnr: `TJS${between(r, 1000000000, 9999999999)}` };
    } else {
      const search = { tripType: "INTERNATIONAL" as const, destination: pick(r, ["Dubai", "Singapore", "Thailand", "Europe (Schengen)"]), startDate: toDay(travel), endDate: toDay(addDays(travel, 6)), travellers: 1, ages: [32] };
      const plans = tripsafePlans(DEFAULT_RATE_CARD, search);
      const plan = plans[between(r, 0, 4)];
      net = plan.premium;
      title = `${plan.name} · ${search.destination}`;
      subtitle = `${plan.insurer} · ${fmtDate(search.startDate)} – ${fmtDate(search.endDate)} · 1 traveller`;
      itinerary = { kind: "INSURANCE", search, plan };
      travellers = [t0];
      extra = { pnr: `TSSBX${between(r, 1000000000, 9999999999)}` };
    }
    const pct = kind === "FLIGHT" ? 0.03 : kind === "HOTEL" ? 0.08 : kind === "CAB" ? 0.1 : 0.15;
    const markup = Math.round(net * (corp ? pct / 2 : pct));
    const fee = corp ? 99 : kind === "FLIGHT" ? 199 : kind === "HOTEL" ? 149 : kind === "CAB" ? 49 : 0;
    const usePromo = !corp && r() < 0.22 && kind !== "INSURANCE";
    const discount = usePromo ? Math.min(Math.round(net * 0.08), 1200) : 0;
    const t = computeTotal({ supplierFare: net, markup, addonsTotal: 0, convenienceFee: fee, gstRate: 18, discount });
    const b = await db.booking.create({
      data: {
        ref: ref(),
        product: kind,
        status,
        channel: corp ? "CORPORATE" : "B2C",
        userId: cust.id,
        travellerUserId: corp ? cust.id : undefined,
        companyId: corp ? acme.id : undefined,
        contactName: cust.name,
        contactEmail: cust.email,
        contactPhone: cust.phone ?? "9876500000",
        supplier: "MOCK",
        supplierRef: `TJ${between(r, 100000000, 999999999)}`,
        title,
        subtitle,
        travelDate: travel,
        itinerary: JSON.stringify(itinerary),
        travellers: JSON.stringify(travellers),
        supplierFare: t.supplierFare,
        markup: t.markup,
        convenienceFee: t.convenienceFee,
        gstOnFee: t.gstOnFee,
        discount: t.discount,
        total: t.total,
        promoCode: usePromo ? pick(r, kind === "FLIGHT" ? ["FLYMAX", "MAXFIRST"] : kind === "HOTEL" ? ["STAYMORE"] : ["CABRIDE"]) : null,
        pnr: status === "CONFIRMED" || status === "CANCELLED" ? (extra.pnr as string) : null,
        invoiceNo: status === "CONFIRMED" || status === "CANCELLED" ? `MTI/2026-27/${String(invoice++).padStart(6, "0")}` : null,
        policyViolations: status === "PENDING_APPROVAL" ? JSON.stringify([kind === "HOTEL" ? "This hotel is above the ₹7,500 per room-night limit." : `Booked ${aheadDays} day(s) ahead; policy asks for 3.`]) : "[]",
        markupRuleId: corp && (kind === "FLIGHT" || kind === "HOTEL") ? ruleId[kind === "FLIGHT" ? "Acme corporate flights" : "Acme corporate hotels"] : kind === "FLIGHT" ? ruleId[isDomestic(...(((itinerary as { search: { from: string; to: string } }).search) ? [(itinerary as { search: { from: string } }).search.from, (itinerary as { search: { to: string } }).search.to] : ["DEL", "BOM"]) as [string, string]) ? "Domestic flights" : "International flights"] : kind === "HOTEL" ? ruleId["Hotels (all)"] : kind === "CAB" ? ruleId["Cabs"] : ruleId["Travel insurance"],
        failureReason: status === "FAILED" ? "Fare sold out at the airline during ticketing" : status === "PAYMENT_FAILED" ? "Payment was not completed" : null,
        createdAt,
        updatedAt: createdAt,
      },
    });
    if (corp && status !== "PENDING_APPROVAL" && status !== "PAYMENT_FAILED") {
      ledger.push({ at: createdAt, type: "DEBIT", amount: b.total, note: `${b.ref} · ${title}`, bookingId: b.id });
      if (status === "CANCELLED" || status === "FAILED") ledger.push({ at: new Date(createdAt.getTime() + 3600_000), type: "REFUND", amount: b.total, note: `Refund · ${b.ref}`, bookingId: b.id });
    }
    if (status !== "PENDING_APPROVAL") {
      const provider = corp ? "WALLET" : "PAYGLOCAL";
      await db.payment.create({
        data: {
          bookingId: b.id,
          provider,
          merchantTxnId: `MTX${b.ref}`,
          gid: provider === "PAYGLOCAL" ? `gl_${b.ref.toLowerCase()}` : null,
          amount: b.total,
          status: status === "CONFIRMED" ? "SUCCESS" : status === "CANCELLED" || status === "FAILED" ? "REFUNDED" : "FAILED",
          method: provider === "PAYGLOCAL" ? pick(r, ["CARD", "UPI_INTENT", "INB"]) : "WALLET",
          createdAt,
        },
      });
    }
    // Funnel journey for each booking
    await db.funnelSession.create({
      data: {
        sid: `seed-${b.id}`,
        userId: cust.id,
        email: cust.email,
        phone: cust.phone,
        name: cust.name,
        product: kind,
        stage: status === "CONFIRMED" ? "COMPLETED" : "PAYMENT",
        searchLabel: title,
        itemLabel: `${title} · ${subtitle}`,
        itemPrice: b.total,
        bookingId: b.id,
        device: r() < 0.62 ? "Mobile" : "Desktop",
        completed: status === "CONFIRMED",
        startedAt: new Date(createdAt.getTime() - between(r, 3, 25) * 60000),
        updatedAt: createdAt,
      },
    }).then(async (fs) => {
      const steps = status === "CONFIRMED" ? ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT", "COMPLETED"] : ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT"];
      for (let k = 0; k < steps.length; k++) {
        await db.funnelEvent.create({ data: { sessionId: fs.id, stage: steps[k], detail: k < 2 ? title : `${title} · ${subtitle}`, createdAt: new Date(createdAt.getTime() - (steps.length - 1 - k) * 70000) } });
      }
    });
  }

  // Write the wallet ledger in order and set the final balance
  ledger.sort((a, b) => a.at.getTime() - b.at.getTime());
  let bal = 0;
  for (const e of ledger) {
    bal += e.type === "DEBIT" ? -e.amount : e.amount;
    await db.walletTxn.create({ data: { companyId: acme.id, type: e.type, amount: e.amount, balanceAfter: bal, note: e.note, bookingId: e.bookingId, createdAt: e.at } });
  }
  await db.company.update({ where: { id: acme.id }, data: { walletBalance: bal } });

  // Abandoned journeys (no booking or stopped at details/payment)
  console.log("Generating abandoned journeys…");
  const stages = ["SEARCH", "RESULTS", "RESULTS", "RESULTS", "SELECT", "SELECT", "TRAVELLERS", "TRAVELLERS", "PAYMENT"];
  for (let i = 0; i < 140; i++) {
    const minsAgo = Math.floor(Math.pow(r(), 1.35) * 60 * 24 * 80) + 35;
    const at = new Date(Date.now() - minsAgo * 60000);
    const kind = pick(r, ["FLIGHT", "FLIGHT", "FLIGHT", "HOTEL", "HOTEL", "CAB", "INSURANCE"]);
    const stage = pick(r, stages);
    const known = ["TRAVELLERS", "PAYMENT"].includes(stage) || r() < 0.15;
    const f = pick(r, FIRST);
    const l = pick(r, LAST);
    let label = "";
    if (kind === "FLIGHT") {
      const [a, b] = pick(r, routes);
      label = `${a} → ${b} · ${fmtDate(addDays(new Date(), between(r, 2, 40)))}`;
    } else if (kind === "HOTEL") label = `${pick(r, CITIES).name} · ${between(r, 1, 4)} nights`;
    else if (kind === "CAB") label = `Airport transfer · ${pick(r, ["Bengaluru", "Mumbai", "Delhi", "Goa"])}`;
    else label = `Travel insurance · ${pick(r, ["Dubai", "Bali", "Europe"])}`;
    const price = kind === "FLIGHT" ? between(r, 3500, 42000) : kind === "HOTEL" ? between(r, 3000, 38000) : kind === "CAB" ? between(r, 600, 3800) : between(r, 400, 2500);
    const s = await db.funnelSession.create({
      data: {
        sid: `seed-ab-${i}`,
        product: kind,
        stage,
        searchLabel: label,
        itemLabel: ["SEARCH", "RESULTS"].includes(stage) ? null : label,
        itemPrice: ["SEARCH", "RESULTS"].includes(stage) ? null : price,
        email: known ? `${f.toLowerCase()}.${l.toLowerCase()}@example.com` : null,
        phone: known ? `9${between(r, 100000000, 999999999)}` : null,
        name: known ? `${f} ${l}` : null,
        device: r() < 0.65 ? "Mobile" : "Desktop",
        startedAt: new Date(at.getTime() - between(r, 2, 30) * 60000),
        updatedAt: at,
      },
    });
    const upto = ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT"].indexOf(stage);
    for (let k = 0; k <= upto; k++) {
      await db.funnelEvent.create({ data: { sessionId: s.id, stage: ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT"][k], detail: label, createdAt: new Date(at.getTime() - (upto - k) * 90000) } });
    }
  }
  console.log("Seed complete.");
  console.log("  Admin:     admin@maxtravel.in / " + (LIVE ? "(password below)" : "Admin@123"));
  console.log("  Customer:  demo@maxtravel.in / " + (LIVE ? "(password below)" : "Demo@123"));
  console.log("  Corporate: travel@acme.test / " + (LIVE ? "(password below)" : "Corp@123") + " (admin), manager@acme.test (approver), employee@acme.test (traveller)");
  if (LIVE) console.log("  Password for all of them: the SEED_PASSWORD you set.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
