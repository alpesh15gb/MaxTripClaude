// Choices for the tour package and visa enquiry forms, shared by the forms and the server.
export const ENQUIRY_STATUSES = ["NEW", "CONTACTED", "QUOTED", "BOOKED", "CLOSED"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_LABEL: Record<EnquiryStatus, string> = { NEW: "New", CONTACTED: "Contacted", QUOTED: "Quote sent", BOOKED: "Booked", CLOSED: "Closed" };
export const VISA_PURPOSES = ["Tourist", "Business", "Visiting family or friends", "Student", "Work", "Transit"] as const;
export const BUDGETS = ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000 – ₹1 lakh", "₹1 – 2 lakh", "Above ₹2 lakh", "Not sure yet"] as const;
export const HOTEL_TYPES = ["3 star", "4 star", "5 star", "Any"] as const;


// Shown as quick picks on the forms.
export const TOUR_IDEAS = ["Dubai", "Thailand", "Bali", "Singapore", "Maldives", "Vietnam", "Europe", "Kashmir", "Kerala", "Goa", "Himachal", "Andaman"] as const;
export const VISA_COUNTRIES = ["UAE (Dubai)", "Schengen (Europe)", "United Kingdom", "USA", "Canada", "Australia", "Singapore", "Thailand", "Malaysia", "Vietnam", "Japan", "Saudi Arabia"] as const;
