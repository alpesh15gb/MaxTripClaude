// One plain email address. Shared by the forms and the server, so both agree on what is accepted.
const LOCAL = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*";
const LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const ONE = new RegExp(`^${LOCAL}@(?:${LABEL}\\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$`);

/** True for a single address and nothing else: no lists, display names, spaces or line breaks. */
export const isEmailAddress = (s: string | null | undefined): s is string => !!s && s.length <= 254 && ONE.test(s);
