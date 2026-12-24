export const RETENTION_KEYS = { travellerIds: "privacy.travellerIdDays", enquiries: "privacy.enquiryDays" } as const;
export const RETENTION_MIN = 30;
export const RETENTION_MAX = 3650;

/** A saved number of days, or null when none is set. An unreadable or too small value counts as none, so it never deletes. */
export function retentionDays(v: string | null | undefined): number | null {
  const n = /^\d{1,4}$/.test(v?.trim() ?? "") ? Number(v) : NaN;
  return n >= RETENTION_MIN && n <= RETENTION_MAX ? n : null;
}
