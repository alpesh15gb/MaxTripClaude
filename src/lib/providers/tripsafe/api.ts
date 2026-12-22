// TripSafe v2 API (TripJack travel insurance), on the same host and key as flights:
// POST /insurance/v2/search, POST /insurance/v2/booking, GET /insurance/v2/booking/{id}.
// Shapes follow MaxTravel's earlier app, which ran against TripJack's test server.
import { SupplierError } from "../types";
import { tripjackBase, tripjackKey } from "../tripjack/account";
import { parseAnswer } from "../tripjack/client";

export interface TsBenefit { name: string; type?: string; visibility?: string; sumInsured?: string; description?: string }
export interface TsPlan {
  productId: string;
  productName?: string;
  planCoverage?: string;
  insuranceProvider?: string;
  planType?: string;
  fareDetails: { totalFare: number };
  productBenefits?: TsBenefit[];
}
export interface TsSearchResult { searchId: string; productInfo: TsPlan[]; tnc?: { insurance?: string; tripjack?: string; assistance?: string } }
export interface TsSearch { startDate: string; endDate: string; travellerDobs: string[]; destinations: { key: string; type: "COUNTRY" }[]; journeyType: "DOMESTIC" | "INTERNATIONAL"; funnelType: "EMBEDDED" }
export interface TsBooking { bookingId: string; status: string; paymentResult?: { status: string; errorCode?: string } }
export interface TsBookingDetail {
  status: string;
  bookingId: string;
  totalAmount?: number;
  productInfo?: { insuranceTravellerInfos?: { firstName?: string; lastName?: string; policyId?: string; coiUrl?: string }[] };
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = tripjackKey();
  if (!key) throw new SupplierError("TRIPJACK_API_KEY is not set", "CONFIG");
  let res: Response;
  try {
    // TripSafe rejects a trailing slash; paths here never end with one.
    res = await fetch(tripjackBase() + path, {
      method,
      headers: { apikey: key, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
      redirect: "error",
      cache: "no-store",
    });
  } catch {
    throw new SupplierError("The insurance service did not respond. Please try again.", "TIMEOUT");
  }
  const text = await res.text().catch(() => {
    throw new SupplierError("The insurance service did not finish its answer. Please try again.", "NETWORK");
  });
  const json = parseAnswer(text, res) as { success?: boolean; data?: T; error?: { code?: string; message?: string } };
  if (!res.ok || json.success !== true || json.data === undefined) {
    const code = typeof json.error?.code === "string" ? json.error.code : `HTTP_${res.status}`;
    console.warn("[tripsafe] request failed", { path: path.replace(/\/[A-Za-z0-9_-]{8,}$/, "/:id"), status: res.status, code });
    throw new SupplierError(code === "INS_8353" ? "No insurance plan is available for this trip." : "The insurance service could not complete this request.", code, undefined, res.status);
  }
  return json.data;
}

export const searchTripsafe = (s: TsSearch) => call<TsSearchResult>("POST", "/insurance/v2/search", s);
export const bookTripsafe = (payload: unknown) => call<TsBooking>("POST", "/insurance/v2/booking", payload);
export function tripsafeDetail(bookingId: string) {
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(bookingId)) throw new SupplierError("Invalid insurance booking reference.", "INVALID_ID");
  return call<TsBookingDetail>("GET", `/insurance/v2/booking/${bookingId}`);
}
