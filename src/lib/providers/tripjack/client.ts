// Thin HTTP client for TripJack's v1 API.
// Endpoint paths and field names follow TripJack's long-standing v1 contract. TripJack shares its
// docs only with registered partners, so verify against the docs that come with your API key
// (see docs/tripjack-api.md). Production also needs your server's outbound IP whitelisted.
import { SupplierError } from "../types";

const BASE = () => process.env.TRIPJACK_BASE_URL || "https://apitest.tripjack.com";

export async function tj<T = unknown>(path: string, body: unknown, timeoutMs = 45000): Promise<T> {
  const key = process.env.TRIPJACK_API_KEY;
  if (!key) throw new SupplierError("TRIPJACK_API_KEY is not set", "CONFIG");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      status?: { success?: boolean; httpStatus?: number };
      errors?: { errCode?: string; message?: string; details?: string }[];
    } & T;
    if (!res.ok || json?.status?.success === false || (json.errors && json.errors.length)) {
      const e = json.errors?.[0];
      throw new SupplierError(e?.message || e?.details || `Booking service error ${res.status}`, e?.errCode || `HTTP_${res.status}`, json.errors);
    }
    return json;
  } catch (err) {
    if (err instanceof SupplierError) throw err;
    if ((err as Error).name === "AbortError") throw new SupplierError("The booking service took too long to answer", "TIMEOUT");
    throw new SupplierError(`Booking service request failed: ${(err as Error).message}`, "NETWORK");
  } finally {
    clearTimeout(t);
  }
}
