// TripSafe's search takes destinations as ISO country codes. Visitors type a country, city or
// region, so map what they typed to a code. Country names come from the runtime's own list.

const ALIASES: Record<string, string> = {
  uae: "AE", dubai: "AE", "abu dhabi": "AE", sharjah: "AE", emirates: "AE",
  usa: "US", us: "US", america: "US", "united states of america": "US", "new york": "US", "las vegas": "US",
  uk: "GB", britain: "GB", "great britain": "GB", england: "GB", london: "GB", scotland: "GB",
  bali: "ID", jakarta: "ID", bangkok: "TH", phuket: "TH", pattaya: "TH", paris: "FR", rome: "IT", milan: "IT",
  tokyo: "JP", seoul: "KR", "south korea": "KR", korea: "KR", "kuala lumpur": "MY", langkawi: "MY",
  hongkong: "HK", "hong kong": "HK", macau: "MO", sydney: "AU", melbourne: "AU", auckland: "NZ",
  doha: "QA", muscat: "OM", riyadh: "SA", jeddah: "SA", mecca: "SA", makkah: "SA", medina: "SA", madinah: "SA",
  istanbul: "TR", turkiye: "TR", baku: "AZ", tbilisi: "GE", almaty: "KZ", tashkent: "UZ",
  kathmandu: "NP", colombo: "LK", male: "MV", maldives: "MV", thimphu: "BT", dhaka: "BD",
  zurich: "CH", geneva: "CH", amsterdam: "NL", holland: "NL", barcelona: "ES", madrid: "ES", berlin: "DE", munich: "DE",
  prague: "CZ", vienna: "AT", "czech republic": "CZ", russia: "RU", moscow: "RU", toronto: "CA", vancouver: "CA",
  mauritius: "MU", seychelles: "SC", nairobi: "KE", "cape town": "ZA", cairo: "EG", vietnam: "VN", hanoi: "VN", "ho chi minh": "VN",
  singapore: "SG", cambodia: "KH", "siem reap": "KH", philippines: "PH", manila: "PH",
};

const clean = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

// Codes the runtime names that aren't countries.
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "ZZ", "QO", "XA", "XB", "FX"]);
/** TripSafe doesn't insure trips to these. */
export const NOT_INSURED = new Set(["MM", "IR", "KP"]);

let byName: Map<string, string> | null = null;
function names() {
  if (byName) return byName;
  byName = new Map();
  const dn = new Intl.DisplayNames(["en"], { type: "region" });
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      // Retired codes carry the name of today's country (DD is "Germany" too), so only current ones count.
      if (Intl.getCanonicalLocales(`und-${code}`)[0] !== `und-${code}`) continue;
      let name: string | undefined;
      try {
        name = dn.of(code);
      } catch {
        continue;
      }
      if (name && name !== code && !NOT_COUNTRIES.has(code) && !byName.has(clean(name))) byName.set(clean(name), code);
    }
  return byName;
}


/** Country codes for what the visitor typed, e.g. "Dubai" -> ["AE"], "France, Italy" -> ["FR", "IT"]. */
export function destinationCountries(text: string): string[] {
  // Some countries have "and" in their name, such as Trinidad & Tobago.
  const whole = names().get(clean(text));
  if (whole) return [whole];
  const out = new Set<string>();
  for (const part of text.split(/,|&|\band\b|\//i)) {
    const t = clean(part);
    if (!t) continue;
    const two = /^[a-z]{2}$/.test(t) ? t.toUpperCase() : undefined;
    const code = ALIASES[t] ?? names().get(t) ?? (two && [...names().values()].includes(two) ? two : undefined);
    if (code) out.add(code);
  }
  return [...out];
}

/** Country names for a datalist on the search form. */
export function countryNames(): string[] {
  return [...names().keys()].map((n) => n.replace(/\b\w/g, (c) => c.toUpperCase())).sort();
}
