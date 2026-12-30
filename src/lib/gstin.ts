// GSTIN: state code, PAN, entity number, "Z" and a check character worked out from the first 14.
// The check character catches mistyped and made-up numbers without asking the GST portal.
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/** GST state and territory codes, with 97 (other territory) and 99 (centre). */
const isState = (n: number) => (n >= 1 && n <= 38) || n === 97 || n === 99;

export function gstinCheckChar(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CHARS.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export function validGstin(raw: string) {
  const s = raw.trim().toUpperCase();
  return SHAPE.test(s) && isState(Number(s.slice(0, 2))) && gstinCheckChar(s) === s[14];
}

export const GSTIN_ERROR = "This GSTIN isn't valid. Please check it against your GST certificate.";
