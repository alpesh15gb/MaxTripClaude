import { afterEach, describe, expect, it, vi } from "vitest";
import { barcodeText, isInternational, joinPnrs, journeys, legsByPnr, paxCount, reachBy, readPnrs, seatOn, shortBaggage, ticketFor, tidyBaggage } from "@/lib/booking/ticket";
import { tripjackFlights } from "@/lib/providers/tripjack/flights";
import type { FlightSegment } from "@/lib/providers/types";

const seg = (o: Partial<FlightSegment> = {}): FlightSegment => ({
  id: "1", airline: "AI", airlineName: "Air India", flightNo: "101", from: "HYD", fromCity: "Hyderabad", to: "BOM", toCity: "Mumbai",
  depart: "2027-02-10T13:45", arrive: "2027-02-10T15:35", durationMin: 110, ...o,
});
const pax = (...types: ("ADULT" | "CHILD" | "INFANT")[]) => types.map((type) => ({ type }));

describe("flight e-ticket details", () => {
  it("gives each traveller their own ticket number, or none when the count doesn't match", () => {
    expect(ticketFor(pax("ADULT", "CHILD"), ["A", "B"], 1)).toBe("B");
    expect(ticketFor(pax("ADULT", "INFANT", "ADULT"), ["A", "B"], 2)).toBe("B");
    expect(ticketFor(pax("ADULT", "INFANT"), ["A"], 1)).toBeUndefined();
    expect(ticketFor(pax("ADULT", "INFANT"), ["A", "I"], 1)).toBe("I");
    expect(ticketFor(pax("ADULT", "ADULT"), ["A", "A", "B", "B"], 1)).toBeUndefined();
  });

  it("keeps one PNR short and names the route when there are several", () => {
    expect(joinPnrs({ "HYD-DEL": "ABC123", "DEL-LHR": "ABC123" })).toBe("ABC123");
    expect(joinPnrs({})).toBeUndefined();
    const two = joinPnrs({ "HYD-BOM": "ABC123", "BOM-HYD": "XYZ789" });
    expect(two).toBe("HYD-BOM ABC123, BOM-HYD XYZ789");
    expect(readPnrs(two)).toEqual([{ route: "HYD-BOM", pnr: "ABC123" }, { route: "BOM-HYD", pnr: "XYZ789" }]);
    const legs = [seg(), seg({ id: "2", from: "BOM", to: "HYD" })];
    expect(legsByPnr(legs, readPnrs(two)).map((g) => [g.pnr, g.segs.length])).toEqual([["ABC123", 1], ["XYZ789", 1]]);
    expect(legsByPnr(legs, readPnrs("HYD-BOM ABC123, BOM-DEL XYZ789"))).toEqual([]);
    expect(readPnrs("ABC123")).toEqual([{ route: undefined, pnr: "ABC123" }]);
    expect(readPnrs(null)).toEqual([]);
  });

  it("tidies the airline's baggage text", () => {
    expect(tidyBaggage("15 Kilograms (01 Piece only)")).toBe("15 kg (1 piece)");
    expect(tidyBaggage("7 Kg")).toBe("7 kg");
    expect(tidyBaggage("2 x 7 kg")).toBe("2 x 7 kg");
    expect(shortBaggage("15 Kilograms (01 Piece only)")).toBe("15 kg");
    expect(shortBaggage("As per airline")).toBe("As per airline");
    expect(shortBaggage(undefined)).toBe("As per airline");
  });

  it("asks people to come 2 hours early, or 3 for an international flight", () => {
    expect(reachBy([seg()])).toBe("2027-02-10T11:45");
    expect(isInternational([seg({ to: "DXB" })])).toBe(true);
    expect(reachBy([seg({ to: "DXB", depart: "2027-02-10T01:30" })])).toBe("2027-02-09T22:30");
  });

  it("splits a round trip, reads seats and counts passengers", () => {
    const back = seg({ id: "2", from: "BOM", to: "HYD" });
    const it_ = { option: { segments: [seg(), back] }, search: { to: "BOM", returnDate: "2027-02-15" } } as never;
    expect(journeys(it_).back).toEqual([back]);
    const addons = [{ traveller: 0, type: "seat" as const, code: "x", label: "Seat 14A · HYD–BOM", amount: 0, segmentId: "1" }];
    expect(seatOn(addons, 0, "1")).toBe("14A");
    expect(seatOn(addons, 0, "2")).toBeUndefined();
    expect(paxCount(pax("ADULT", "ADULT", "CHILD"))).toBe("2 Adults · 1 Child");
  });

  it("writes the barcode in the airlines' layout, and none when a detail is missing", () => {
    const name = { firstName: "Asha", lastName: "Sample" };
    const one = barcodeText(name, [{ seg: seg(), seat: "14A" }], "ABC123", "ECONOMY");
    expect(one).toBe("M1SAMPLE/ASHA         EABC123 HYDBOMAI 0101 041Y014A00000000");
    expect(one).toHaveLength(60);
    expect(barcodeText(name, [{ seg: seg() }, { seg: seg({ id: "2" }) }], "ABC123", "BUSINESS")).toHaveLength(97);
    expect(barcodeText(name, [{ seg: seg() }], "", "ECONOMY")).toBeNull();
    expect(barcodeText({ firstName: "", lastName: "Sample" }, [{ seg: seg() }], "ABC123", "ECONOMY")).toBeNull();
  });
});

describe("TripJack ticket details", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it("keeps one ticket entry per traveller and every airline's PNR", async () => {
    vi.stubEnv("TRIPJACK_API_KEY", "test-key");
    const person = (n: string) => ({ pnrDetails: { "HYD-BOM": "ABC123", "BOM-HYD": "XYZ789" }, ticketNumberDetails: { "HYD-BOM": n, "BOM-HYD": n } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ order: { status: "SUCCESS" }, itemInfos: { AIR: { travellerInfos: [person("111"), person("222")] } }, status: { success: true, httpStatus: 200 } }), { status: 200 })));
    expect(await tripjackFlights.status!("TJ1")).toMatchObject({ status: "CONFIRMED", pnr: "HYD-BOM ABC123, BOM-HYD XYZ789", ticketNumbers: ["111", "222"] });
  });
});
