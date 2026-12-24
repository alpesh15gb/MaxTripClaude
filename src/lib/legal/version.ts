/** The date printed on the policy pages. Change it whenever their wording changes: it is stored with
 * every consent, so we can show which version someone agreed to. */
export const LEGAL_UPDATED = "24 December 2026";

/** What is stored when someone ticks the consent box on a form. */
export const consentStamp = () => ({ consentAt: new Date(), consentVersion: LEGAL_UPDATED });

export const consentGiven = (fd: { get(k: string): unknown }) => fd.get("consent") === "on";
export const CONSENT_NEEDED = "Please tick the box to agree to the terms and the privacy policy.";
