import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { mockFlights, mockSeatMap } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { mapSeatMap } from "@/lib/providers/tripjack/flights";
import { createFlightDraft, saveDetails } from "@/lib/booking/service";
import { checkSeats, clearSeatCache, seatMapsFor } from "@/lib/booking/seats";
import { clearSearchCache } from "@/lib/search-cache";
import type { Itinerary, SelectedAddon, Traveller } from "@/lib/booking/types";
import type { FlightSearch, FlightSegment, SegmentSeatMap } from "@/lib/providers/types";
import { addDays, safeJson, toDay } from "@/lib/format";

const day = (n: number) => toDay(addDays(new Date(), n));
const q = (n = 20): FlightSearch => ({ from: "HYD", to: "DEL", date: day(n), pax: { adults: 1, children: 1, infants: 1 }, cabin: "ECONOMY" });
const contact = { name: "Asha Rao", email: "asha@example.com", phone: "9876543210" };
const people = [
  { type: "ADULT" as const, title: "Ms", firstName: "Asha", lastName: "Rao", gender: "F" },
  { type: "CHILD" as const, title: "Master", firstName: "Kabir", lastName: "Rao", gender: "M", dob: day(-8 * 365) },
  { type: "INFANT" as const, title: "Miss", firstName: "Mira", lastName: "Rao", gender: "F", dob: day(-300) },
];

async function draft(s: FlightSearch) {
  const r = await searchedFlights(s);
  return createFlightDraft({ channel: "B2C" }, s, [r.onward[0].fares[0].id]);
}
const flightOf = (b: { itinerary: string }) => safeJson<Itinerary>(b.itinerary, null as never) as Extract<Itinerary, { kind: "FLIGHT" }>;

beforeAll(async () => {
  await db.payment.deleteMany();
  await db.booking.deleteMany();
  await db.markupRule.deleteMany();
});
afterEach(() => {
  vi.restoreAllMocks();
  clearSearchCache();
  clearSeatCache();
});

describe("Sandbox seat maps", () => {
  const seg = (aircraft: string): FlightSegment => ({ id: "S1", airline: "6E", airlineName: "IndiGo", flightNo: "6E 2134", from: "HYD", to: "DEL", fromCity: "Hyderabad", toCity: "Delhi", depart: "2027-01-10T06:10", arrive: "2027-01-10T08:20", durationMin: 130, aircraft });

  it("lays out a narrow-body 3-3 with no row 13, exit rows and free seats", () => {
    const m = mockSeatMap(seg("A320neo"));
    expect(m.cols).toBe(6);
    expect(m.seats.some((s) => s.seatNo.startsWith("13"))).toBe(false);
    expect(m.seats.filter((s) => s.legroom).length).toBeGreaterThan(0);
    expect(m.seats.some((s) => s.amount === 0 && !s.booked)).toBe(true);
    expect(m.seats.find((s) => s.seatNo === "1A")?.amount).toBe(1500);
    // Aisle seats sit either side of the aisle: C and D.
    expect(m.seats.filter((s) => s.aisle && s.row === 5).map((s) => s.seatNo.slice(-1))).toEqual(["C", "D"]);
  });

  it("gives an ATR a 2-2 cabin and stays the same for the same flight", () => {
    expect(mockSeatMap(seg("ATR 72")).cols).toBe(4);
    expect(mockSeatMap(seg("A320neo"))).toEqual(mockSeatMap(seg("A320neo")));
  });
});

describe("TripJack seat map", () => {
  it("reads TripJack's seat positions and falls back to the seat number", () => {
    const s = { id: "1234", flightNo: "6E 2134", from: "HYD", to: "DEL" } as FlightSegment;
    const m = mapSeatMap(s, {
      sData: { row: 30, column: 6 },
      sInfo: [
        { seatNo: "12A", code: "12A", amount: 350, isBooked: false, isLegroom: true, isAisle: false, seatPosition: { row: 12, column: 1 } },
        { seatNo: "14C", code: "14C", amount: 0, isBooked: true, isAisle: true },
        { code: "" },
      ],
    });
    expect(m).toMatchObject({ segmentId: "1234", rows: 30, cols: 6 });
    expect(m.seats).toEqual([
      { code: "12A", seatNo: "12A", row: 12, col: 1, amount: 350, booked: false, legroom: true, aisle: false },
      { code: "14C", seatNo: "14C", row: 14, col: 3, amount: 0, booked: true, legroom: false, aisle: true },
    ]);
  });
});

describe("Seat rules", () => {
  const map: SegmentSeatMap = {
    segmentId: "S1",
    flightNo: "6E 1",
    from: "HYD",
    to: "DEL",
    rows: 2,
    cols: 2,
    seats: [
      { code: "1A", seatNo: "1A", row: 1, col: 1, amount: 1200, booked: false, legroom: true, aisle: false },
      { code: "1B", seatNo: "1B", row: 1, col: 2, amount: 0, booked: true, legroom: false, aisle: true },
      { code: "2A", seatNo: "2A", row: 2, col: 1, amount: 300, booked: false, legroom: false, aisle: false },
      { code: "2B", seatNo: "2B", row: 2, col: 2, amount: 0, booked: false, legroom: false, aisle: true },
    ],
  };
  const tr = people as unknown as Traveller[];
  const pick = (traveller: number, code: string) => ({ traveller, code, segmentId: "S1" });

  it("prices seats from the airline's map", () => {
    const out = checkSeats(tr, [{ ...pick(0, "2A") }], [map]);
    expect(out).toEqual([{ traveller: 0, type: "seat", code: "2A", label: "Seat 2A · HYD–DEL", amount: 300, segmentId: "S1" }]);
  });
  it("refuses taken seats, doubles, infants and children in exit rows", () => {
    expect(() => checkSeats(tr, [pick(0, "1B")], [map])).toThrow(/just been taken/);
    expect(() => checkSeats(tr, [pick(0, "2A"), pick(1, "2A")], [map])).toThrow(/picked twice/);
    expect(() => checkSeats(tr, [pick(0, "2A"), pick(0, "2B")], [map])).toThrow(/one seat per flight/);
    expect(() => checkSeats(tr, [pick(2, "2B")], [map])).toThrow(/lap/);
    expect(() => checkSeats(tr, [pick(1, "1A")], [map])).toThrow(/exit row/);
    expect(() => checkSeats(tr, [pick(0, "9Z")], [map])).toThrow(/isn't on this flight/);
  });
});

describe("Seats at checkout", () => {
  it("adds picked seats to the total and to the traveller sent to the airline", async () => {
    const b = await draft(q());
    const it = flightOf(b);
    expect(it.seatSelection).toBe(true);
    const [m] = await seatMapsFor(b.supplierRef!, it.option);
    const paid = m.seats.find((s) => !s.booked && s.amount > 0 && !s.legroom)!;
    const free = m.seats.find((s) => !s.booked && s.amount === 0)!;
    const addons: SelectedAddon[] = [
      { traveller: 0, type: "seat", code: paid.code, label: "x", amount: 1, segmentId: m.segmentId },
      { traveller: 1, type: "seat", code: free.code, label: "x", amount: 99999, segmentId: m.segmentId },
    ];
    const saved = await saveDetails(b.id, { travellers: people, contact, addons });
    expect(saved.addonsTotal).toBe(paid.amount);
    expect(saved.total).toBeCloseTo(b.total + paid.amount, 0);
    const ts = safeJson<Traveller[]>(saved.travellers, []);
    expect(ts[0].seats).toEqual([{ segmentId: m.segmentId, code: paid.code }]);
    expect(ts[1].seats).toEqual([{ segmentId: m.segmentId, code: free.code }]);
    expect(ts[2].seats).toBeUndefined();
  });

  it("rejects a seat the airline shows as taken", async () => {
    const b = await draft(q(21));
    const it = flightOf(b);
    const [m] = await seatMapsFor(b.supplierRef!, it.option);
    const taken = m.seats.find((s) => s.booked)!;
    await expect(saveDetails(b.id, { travellers: people, contact, addons: [{ traveller: 0, type: "seat", code: taken.code, label: "", amount: 0, segmentId: m.segmentId }] })).rejects.toThrow(/just been taken/);
  });

  it("asks the airline for the seat map once per few minutes", async () => {
    const b = await draft(q(22));
    const it = flightOf(b);
    const spy = vi.spyOn(mockFlights, "seatMap");
    await seatMapsFor(b.supplierRef!, it.option);
    await seatMapsFor(b.supplierRef!, it.option);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
