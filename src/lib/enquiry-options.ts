import { OFFER } from "@/lib/site/offer";
import { AIRPORTS, CITIES } from "@/lib/providers/mock/data";

// Choices for the tour package and visa enquiry forms, shared by the forms and the server.
export const ENQUIRY_STATUSES = ["NEW", "CONTACTED", "QUOTED", "BOOKED", "CLOSED"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_LABEL: Record<EnquiryStatus, string> = { NEW: "New", CONTACTED: "Contacted", QUOTED: "Quote sent", BOOKED: "Booked", CLOSED: "Closed" };
export const VISA_PURPOSES = ["Tourist", "Business", "Visiting family or friends", "Student", "Work", "Transit"] as const;
export const BUDGETS = ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000 – ₹1 lakh", "₹1 – 2 lakh", "Above ₹2 lakh", "Not sure yet"] as const;
export const HOTEL_TYPES = ["3 star", "4 star", "5 star", "Any"] as const;


// Shown as quick picks on the forms.
const ALL_TOUR_IDEAS = ["Dubai", "Thailand", "Bali", "Singapore", "Maldives", "Vietnam", "Europe", "Kashmir", "Kerala", "Goa", "Himachal", "Andaman", "Rajasthan", "Uttarakhand", "Ladakh"] as const;
export const VISA_COUNTRIES = ["UAE (Dubai)", "Schengen (Europe)", "United Kingdom", "USA", "Canada", "Australia", "Singapore", "Thailand", "Malaysia", "Vietnam", "Japan", "Saudi Arabia"] as const;

const MORE_ABROAD = ["Vietnam", "Europe", "USA", "United States", "America", "UK", "England", "Switzerland", "Italy", "Spain", "Greece", "Turkey", "Egypt", "Mauritius", "Seychelles", "Bhutan", "China", "Hong Kong", "South Korea", "Canada", "New Zealand", "Saudi Arabia", "Oman", "South Africa", "Kenya", "Russia", "Azerbaijan", "Georgia", "Pattaya", "Krabi"];
const ABROAD = new Set([...MORE_ABROAD, ...AIRPORTS.filter((a) => a.country !== "India").flatMap((a) => [a.city, a.country]), ...CITIES.filter((c) => c.country !== "India").flatMap((c) => [c.name, c.country])].map((s) => s.toLowerCase()));
/** The typed destination names a well-known place outside India. */
export const isAbroad = (destination: string) => {
  const words = ` ${destination.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  return [...ABROAD].some((p) => words.includes(` ${p} `));
};
export const TOUR_IDEAS = ALL_TOUR_IDEAS.filter((d) => OFFER.international || !isAbroad(d)).slice(0, 12);
