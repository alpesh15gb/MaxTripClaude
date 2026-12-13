"use client";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

/**
 * useState that survives going to a detail page and coming back (per tab, per search),
 * so filters and sort aren't lost when a visitor presses Back, as on the big OTA sites.
 * The first render uses `initial` so server and client HTML match; the saved value loads after.
 */
export function useSessionState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(initial);
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    loaded.current = null;
    try {
      const raw = sessionStorage.getItem(key);
      if (raw != null) setV(JSON.parse(raw) as T);
    } catch {}
    loaded.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (loaded.current !== key) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(v));
    } catch {}
  }, [key, v]);
  return [v, setV];
}
