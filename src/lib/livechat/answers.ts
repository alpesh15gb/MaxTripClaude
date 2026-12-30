import "server-only";
import { BRAND } from "@/lib/brand";
import { getSettings, gstRateFrom } from "@/lib/pricing";
import { OFFER, SELF_CANCEL, listOf } from "@/lib/site/offer";

// What the assistant may say. The same texts are the prepared answers when there is no AI, and the only facts the AI
// is given when there is, so both say what the policy pages say. Change those pages and these together.

export interface Topic {
  id: string;
  /** Shown as a suggestion the customer can tap. */
  chip?: string;
  /** Words that point to this topic. */
  words: RegExp;
  text: string;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export async function chatTopics(): Promise<Topic[]> {
  const s = await getSettings();
  const phone = s["brand.supportPhone"] ?? BRAND.phone;
  const email = s["brand.supportEmail"] ?? BRAND.email;
  const gst = gstRateFrom(s["gst.rate"]);
  const fee = (k: string) => Number(s[k]) || 0;
  const fees = (["FLIGHT", "HOTEL", "CAB", ...(OFFER.insurance ? ["INSURANCE"] : [])] as const).map((p) => {
    const n = { FLIGHT: "flights", HOTEL: "hotels", CAB: "cabs", INSURANCE: "travel insurance" }[p as "FLIGHT"];
    return `${n} ${fee(`fee.${p}`) > 0 ? inr(fee(`fee.${p}`)) : "no fee"}`;
  });
  const cancelFee = fee("fee.cancellation");
  const cancelHow = SELF_CANCEL ? "Open /trips, choose the booking and tap Cancel. You see the charges and your refund before you confirm." : `Call ${phone} (${BRAND.hours}) or email ${email} with your booking reference. We tell you the charges and your refund, and cancel once you agree.`;

  const topics: (Topic | false)[] = [
    {
      id: "refund",
      chip: "When will I get my refund?",
      words: /\brefund|money back|paisa wapas|paise wapas/gi,
      text: `We start a refund as soon as the airline, hotel or operator confirms the cancellation, and email you the amount. It goes back the way you paid, and banks usually show it within 5 to 7 working days after that. A flight refund should reach you within about 21 working days of cancelling, usually sooner. If a payment went through but the booking couldn't be confirmed, you get the full amount back. More: /refund-policy`,
    },
    {
      id: "cancel",
      chip: "How do I cancel?",
      words: /\bcancel/gi,
      text: `${cancelHow} You get back what the airline, hotel or operator returns, minus our booking fee${cancelFee > 0 ? ` and our ${inr(cancelFee)} cancellation charge plus GST` : ". We add no cancellation charge of our own"}. Please cancel flights at least 4 hours before departure. More: /refund-policy`,
    },
    {
      id: "change",
      chip: "Change a date or name",
      words: /\b(?:reschedul\w*|postpone\w*|prepone\w*|(?:chang|correct|wrong|spelling|modif|edit)\w*[^.?!]{0,30}\b(?:date|name|time|flight|ticket|booking)s?|(?:date|name) (?:chang|correct)\w*)/gi,
      text: `Ask for a date change from /trips or by calling ${phone}. We get the airline's change fee and any fare difference and confirm them with you before changing anything. Most airlines allow only small spelling corrections to a name, not a different traveller.`,
    },
    {
      id: "baggage",
      chip: "How much baggage can I take?",
      words: /\b(?:bag|bags|baggage|luggage|suitcase|kilos?|\d+ ?kgs?)\b/gi,
      text: `Baggage depends on the airline and the fare. Open a flight's details in the search results to see its cabin and check-in allowance before you pay. It's also on your e-ticket. Where the airline sells extra baggage, you can add it while booking and see the price first.`,
    },
    {
      id: "ticket",
      chip: "Where is my ticket?",
      words: /\b(?:e-?tickets?|my ticket|ticket copy|voucher|find (?:my )?booking|my bookings?|my trips?|pnr|download)\b/gi,
      text: `We email the e-ticket or voucher as soon as the booking is confirmed, so check your spam folder too. You can also open it at /trips. If you booked without an account, use "Find a booking" there with your booking reference and the email or mobile you gave.`,
    },
    {
      id: "checkin",
      words: /\b(?:web ?check-?in|check-?in online|boarding pass|online check-?in)\b/gi,
      text: `Web check-in is on the airline's own website and usually opens 48 hours before a domestic flight, or 24 hours with some airlines. Have your PNR ready. It's on your e-ticket.`,
    },
    {
      id: "fees",
      words: /\b(?:booking fee|convenience|charges?|extra cost|hidden|gst rate|service fee|fees?)\b/gi,
      text: `The price in the search results includes taxes and our service charge. The only extra is one booking fee per booking: ${listOf(fees)}, plus GST at ${gst}%. You see it before you pay. There is no added charge for paying by card, UPI, net banking or wallet. More: /fees`,
    },
    {
      id: "payment",
      words: /\b(?:pay|payment|upi|credit card|debit card|net ?banking|emi|gpay|phonepe|paytm)\b/gi,
      text: `You can pay by card, UPI, net banking or wallet on our payment page, and there's no added charge for any of them. If money left your account but the booking wasn't confirmed, you get the full amount back.`,
    },
    {
      id: "invoice",
      words: /\b(?:invoice|gst ?bill|gstin|gst number|tax invoice|bill copy)\b/gi,
      text: `We email an invoice with every booking, and it's also on the booking's page under /trips. To have your company's GSTIN on it, add it at checkout.`,
    },
    OFFER.visa && {
      id: "visa",
      chip: "Do you help with visas?",
      words: /\bvisas?\b/gi,
      text: `Yes, our desk helps with visa applications. Tell us your destination and dates at /visa and we'll call you with the documents, the cost and the time it takes. These depend on the country and on your passport, and the embassy makes the decision.`,
    },
    {
      id: "tours",
      words: /\b(?:tours?|packages?|holidays?|honeymoon|itinerary|trip plan)\b/gi,
      text: `We plan holidays around your dates and budget. Send your destination at /tours and our desk will call you with a plan and a price. You pay nothing until you agree to it.`,
    },
    OFFER.insurance && {
      id: "insurance",
      words: /\binsurance\b/gi,
      text: `You can buy travel insurance at /insurance, or add it to a flight while booking. The plan page lists what is covered. Once a policy is issued, the premium comes back only if the insurer allows it.`,
    },
    {
      id: "contact",
      chip: "Phone number and office",
      words: /\b(?:contact|phone|number|address|office|located?|location|timings?|open|hours|email id|whatsapp)\b/gi,
      text: `Call ${phone} or email ${email}. We're open ${BRAND.hours}. Our office: ${BRAND.address.join(", ")}. Map: /contact`,
    },
    {
      id: "book",
      words: /\b(?:book|booking|search|fare|cheap\w*|price)\b/gi,
      text: `Search live prices here: flights at /flights, hotels at /hotels and cabs at /cabs. The full price is shown before you pay, and you don't need an account to book.`,
    },
  ];
  return topics.filter((t): t is Topic => !!t);
}

// Asking for a person, in English and the ways people commonly type it in Hindi and Telugu.
const WHO = "(?:person|agent|staff|executive|representative|manager|team|human|someone|somebody|anyone|you people)";
const PERSON = new RegExp(
  `\\b(?:human|real person|live (?:agent|chat|person|support)|(?:talk|speak|chat|connect|transfer|write)(?: me)?(?: to| with)? (?:(?:a|an|the|your|some|any|real|live|travel) )*${WHO}|customer (?:care|service|support)|call me|call ?back|agent|executive|representative|(?:kisi|insaan|aadmi) se baat|baat kar\\w*|matladali|matladandi)\\b|इंसान|बात कर|మాట్లాడ`,
  "i",
);
export const wantsPerson = (text: string) => PERSON.test(text);

// Trouble with one booking. Only staff can look at it, so a prepared answer would waste the customer's time.
const TROUBLE = /\bMT[A-Z0-9]{8}\b|\b(?:complain\w*|fraud|cheat\w*|urgent\w*|emergency|stuck|deducted|debited|not (?:received|credited|working|confirmed|got)|(?:haven'?t|didn'?t|did not|have not) (?:received?|got|get|come)|still (?:waiting|pending|no)|missed|denied|stranded|charged twice|double (?:charge|payment)\w*|refund (?:pending|status)|payment failed)\b/i;
export const needsStaff = (text: string) => TROUBLE.test(text);

const HELLO = /^\W*(?:hi+|hello+|hey+|hii+|namaste|namaskaram|good (?:morning|afternoon|evening)|हाय|नमस्ते|నమస్తే)(?: (?:there|sir|madam|maxi|team))?\W*$/iu;
const THANKS = /^\W*(?:ok(?:ay)?|thanks?|thank ?you|thankyou|thx|great|got it|fine|dhanyavad|shukriya|👍|🙏)(?:[\s,]+(?:so much|a lot|very much|you|sir|madam|thanks?|got it))*\W*$/iu;

/** The prepared answer for a message, or null when a person should answer. */
export function preparedAnswer(text: string, topics: Topic[]): string | null {
  if (HELLO.test(text)) return "Hello! What can I help you with? You can ask about refunds, cancelling, baggage, tickets or fees, or ask for a person at any time.";
  if (THANKS.test(text)) return "You're welcome. Ask me anything else, any time.";
  if (needsStaff(text)) return null;
  let best: { score: number; text: string } | null = null;
  for (const t of topics) {
    const score = new Set((text.match(t.words) ?? []).map((w) => w.toLowerCase())).size;
    if (score > (best?.score ?? 0)) best = { score, text: t.text };
  }
  return best?.text ?? null;
}
