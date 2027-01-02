// HTTP client for TripJack's Hotel API v3.
// Hotels don't live on the flight host: search, room pricing, review and static content are on the
// HMS host, and book, booking details and cancel are on the hotel-booker host. MaxTravel's TripJack
// account uses these v3 hosts (the earlier MaxTravel app called the same ones).
// Hosts default to TripJack's test servers; set TRIPJACK_HOTEL_BASE_URL and
// TRIPJACK_HOTEL_BOOKER_URL for production.
import { SupplierError } from "../types";
import { tripjackKey } from "./account";
import { record } from "./record";

export type HotelHost = "hms" | "booker";

const trim = (v: string) => v.replace(/\/+$/, "");
export const hotelHost = (h: HotelHost) =>
  trim(
    h === "hms"
      ? process.env.TRIPJACK_HOTEL_BASE_URL || "https://apitest-hms.tripjack.com"
      : process.env.TRIPJACK_HOTEL_BOOKER_URL || "https://apitest-hotel-booker.tripjack.com",
  );

/** One TripJack key covers flights, hotels, cabs and TripSafe. */
export const hotelKey = () => tripjackKey();

interface Opts {
  method?: "GET" | "POST";
  timeoutMs?: number;
  /** Largest response accepted, in bytes. Static content can carry big galleries. */
  maxBytes?: number;
}

export async function tjh<T = Record<string, unknown>>(host: HotelHost, path: string, body?: unknown, opts: Opts = {}): Promise<T> {
  const key = hotelKey();
  if (!key) throw new SupplierError("TripJack hotel key is not set", "CONFIG");
  const method = opts.method ?? (body === undefined ? "GET" : "POST");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 45000);
  let status = 0;
  try {
    const request = body === undefined ? undefined : JSON.stringify(body);
    const res = await fetch(hotelHost(host) + path, {
      method,
      headers: { apikey: key, "Content-Type": "application/json", Accept: "application/json" },
      body: request,
      signal: ctrl.signal,
      cache: "no-store",
      redirect: "error",
    });
    status = res.status;
    const max = opts.maxBytes ?? 16 * 1024 * 1024;
    const text = await res.text();
    record({ method, path, request, status: res.status, response: text });
    if (text.length > max) throw new SupplierError("The hotel service sent more data than expected", "TOO_LARGE");
    let json: Record<string, unknown> & {
      status?: { success?: boolean; httpStatus?: number };
      errors?: { errCode?: string; message?: string; details?: string }[];
    } = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      /* not JSON: handled below */
    }
    if (res.ok && !json.status) throw new SupplierError("The hotel service sent an answer we couldn't read", "UNREADABLE", undefined, res.status);
    if (!res.ok || json.status?.success !== true) {
      const e = json.errors?.[0];
      const code = e?.errCode || `HTTP_${res.status}`;
      // Logged for `docker logs`; never includes the key or the request body.
      console.warn("[tripjack-hotel]", method, path.split("?")[0], "http", res.status, "code", code, (e?.message || e?.details || "").slice(0, 200));
      throw SupplierError.said(e?.message || e?.details || `Hotel service error ${res.status}`, code, json.errors, res.status);
    }
    return json as T;
  } catch (err) {
    if (err instanceof SupplierError) throw err;
    const timedOut = (err as Error).name === "AbortError";
    console.warn("[tripjack-hotel]", method, path.split("?")[0], timedOut ? "timed out" : `failed: ${(err as Error).message}`, status || "");
    if (timedOut) throw new SupplierError("The hotel service took too long to answer", "TIMEOUT");
    throw new SupplierError(`Hotel service request failed: ${(err as Error).message}`, "NETWORK");
  } finally {
    clearTimeout(timer);
  }
}
