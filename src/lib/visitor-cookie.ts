// The anonymous visitor id. It opens guest bookings, so only an id we could have made is accepted, and
// in production the __Host- name keeps other subdomains from planting one.
export const VISITOR_COOKIE = process.env.NODE_ENV === "production" ? "__Host-mt_vid" : "mt_vid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isVisitorId = (v: string | null | undefined): v is string => !!v && UUID.test(v);
