"use client";
import { useCallback, useEffect, useState } from "react";
import { AIRPORT_BY_CODE, searchAirports, type Airport } from "@/lib/providers/mock/data";

type World = typeof import("@/lib/airports");
let world: World | null = null;
let loading: Promise<World> | null = null;
const fetchWorld = () =>
  (loading ??= import("@/lib/airports").then(
    (m) => (world = m),
    (e) => {
      loading = null; // a lost connection: the next try starts again
      throw e;
    },
  ));

/**
 * Airports for the browser. The common ones are there from the start; every other airport arrives the
 * first time it is needed: on load(), or because one of the given codes isn't a common one.
 */
export function useAirports(codes: string[] = [], given: Airport[] = []) {
  const [all, setAll] = useState<World | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (world) return setAll(world);
    setFailed(false);
    fetchWorld().then(setAll, () => setFailed(true));
  }, []);
  const find = (code: string): Airport | undefined => AIRPORT_BY_CODE[code] ?? given.find((a) => a.code === code) ?? all?.airportOf(code);
  const missing = !all && !failed && codes.some((c) => c && !find(c));
  useEffect(() => {
    if (missing) load();
  }, [missing, load]);
  return { find, search: all?.searchAllAirports ?? searchAirports, load, ready: !!all, failed };
}
