// Thin HTTP client for TripJack's v1 API.
// Endpoint paths and field names follow TripJack's long-standing v1 contract. TripJack shares its
// docs only with registered partners, so verify against the docs that come with your API key
// (see docs/tripjack-api.md). Production also needs your server's outbound IP whitelisted.
import { SupplierError } from "../types";
import { tripjackKey } from "./account";
import { record } from "./record";

const BASE = () => process.env.TRIPJACK_BASE_URL || "https://apitest.tripjack.com";

/** The answer as JSON. An OK answer that can't be read says nothing about what the supplier did (see isUncertain). */
export function parseAnswer(text: string, res: { ok: boolean; status: number }): unknown {
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object") return v;
  } catch {
    /* handled below */
  }
  if (res.ok) throw new SupplierError("The booking service sent an answer that couldn't be read", "UNREADABLE", undefined, res.status);
  return {};
}

export async function tj<T = unknown>(path: string, body: unknown, timeoutMs = 45000): Promise<T> {
  const key = tripjackKey();
  if (!key) throw new SupplierError("TRIPJACK_API_KEY is not set", "CONFIG");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const request = JSON.stringify(body);
    const res = await fetch(`${BASE()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: request,
      signal: ctrl.signal,
      cache: "no-store",
    });
    const text = await res.text();
    record({ method: "POST", path, request, status: res.status, response: text });
    const json = parseAnswer(text, res) as {
      status?: { success?: boolean; httpStatus?: number };
      errors?: { errCode?: string; message?: string; details?: string }[];
    } & T;
    if (!res.ok || json?.status?.success === false || (json.errors && json.errors.length)) {
      const e = json.errors?.[0];
      throw SupplierError.said(e?.message || e?.details || `Booking service error ${res.status}`, e?.errCode || `HTTP_${res.status}`, json.errors, res.status);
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
