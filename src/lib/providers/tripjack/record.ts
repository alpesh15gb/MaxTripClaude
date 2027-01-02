// A tap on the calls to TripJack, for its certification test logs. Nothing is recorded unless
// the caller asks for it with recordTripjack(), which only the certification run does
// (scripts/tripjack-certify.ts). The website itself never records.
import { AsyncLocalStorage } from "node:async_hooks";
import { tripjackKey } from "./account";

export interface WireCall {
  method: "GET" | "POST";
  /** Path without the host, for example /oms/v1/air/book. */
  path: string;
  /** The body as sent, if there was one. */
  request?: string;
  status: number;
  /** The answer exactly as it came. */
  response: string;
}

type Recorder = (call: WireCall) => void;

const store = new AsyncLocalStorage<Recorder>();

/** Runs `fn` with every TripJack call it makes handed to `recorder`. */
export const recordTripjack = <T>(recorder: Recorder, fn: () => Promise<T>): Promise<T> => store.run(recorder, fn);

export function record(call: WireCall) {
  const recorder = store.getStore();
  if (!recorder) return;
  try {
    // The key travels in a header, which is never handed over. This covers an answer that echoes it.
    const key = tripjackKey();
    const safe = (s: string) => (key ? s.split(key).join("REDACTED") : s);
    recorder({ ...call, request: call.request === undefined ? undefined : safe(call.request), response: safe(call.response) });
  } catch (err) {
    // A log that can't be written must never break a booking.
    console.warn("[tripjack-record]", call.path.split("?")[0], (err as Error).message);
  }
}
