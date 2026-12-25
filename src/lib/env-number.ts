/** A positive number from the server's settings. Anything else (empty, "5 min", 0) gives the fallback, never NaN. */
export function envNumber(name: string, fallback: number) {
  const n = Number(process.env[name]?.replace(/[,_\s]/g, "") || NaN);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
