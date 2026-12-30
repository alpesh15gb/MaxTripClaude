// What the website sells right now. Visa help, travel insurance and trips outside India are switched off
// while the payment gateway account covers travel within India only. To sell one again, set it to true
// and deploy: menus, pages, searches, the sitemap and the policy wording all follow this list.
//
// Bookings already made keep working (tickets, invoices, cancellations). Nothing new can be started or paid.
export const OFFER = { visa: false, insurance: false, international: false };

/** Whether customers can cancel a booking themselves. When off they ask the desk, and staff cancel it in admin. */
export const SELF_CANCEL = false;

/** Places in this country can be searched and booked. */
export const sellsCountry = (country: string | undefined) => country !== undefined && (OFFER.international || country === "India");

/** Pages of a service that is switched off: they answer "page not found". */
export const pageOff = (path: string) =>
  (!OFFER.visa && /^\/visa(\/|$)/i.test(path)) || (!OFFER.insurance && /^\/insurance(\/|$)/i.test(path));

/** "a, b and c" */
export const listOf = (items: (string | false)[]) => {
  const l = items.filter((x): x is string => !!x);
  return l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`;
};
