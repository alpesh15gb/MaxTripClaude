import "server-only";
import type { Booking } from "@prisma/client";
import { alertDesk } from "@/lib/alerts";
import { db } from "@/lib/db";
import { appUrl, emailEnabled, mailLayout, sendBookingNote, sendMail } from "@/lib/email";
import { money, safeJson } from "@/lib/format";
import { forCustomer } from "@/lib/site/customer-text";

// Company trips that need a sign-off: the approver is told when one is waiting, the traveller when it is decided.

/** Everyone in the company who may decide on this trip: the traveller's own approver, or else its admins. */
async function approversOf(b: Pick<Booking, "companyId" | "userId" | "travellerUserId" | "submittedById">) {
  const involved = [b.userId, b.travellerUserId, b.submittedById].filter((x): x is string => !!x);
  const traveller = b.travellerUserId ? await db.user.findUnique({ where: { id: b.travellerUserId }, select: { approverId: true } }) : null;
  const may = { companyId: b.companyId, active: true, id: { notIn: involved } };
  const own = traveller?.approverId ? await db.user.findFirst({ where: { AND: [may, { id: traveller.approverId }], role: { in: ["CORP_APPROVER", "CORP_ADMIN"] } } }) : null;
  return own ? [own] : db.user.findMany({ where: { ...may, role: "CORP_ADMIN" }, take: 10 });
}

/** Asks the approver to look at a trip. When the company has nobody who may approve it, our desk is told, or it would wait forever. */
export async function askForApproval(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { company: true, traveller: true } });
  if (!b?.companyId || b.status !== "PENDING_APPROVAL") return;
  const people = await approversOf(b);
  if (!people.length) {
    await alertDesk(`approval-nobody:${b.id}`, `Nobody can approve ${b.ref}`, [
      `${b.ref} (${b.title}) is waiting for approval at ${b.company?.name}, but the company has no other active admin or approver who may decide on it.`,
      "Ask their travel admin to add a second approver.",
    ], { everyMinutes: 24 * 60 });
    return;
  }
  if (!emailEnabled()) return;
  const why = safeJson<string[]>(b.policyViolations, []);
  for (const p of people) {
    const { html, text } = mailLayout(
      "A trip needs your approval",
      [
        `Hi ${p.name.split(" ")[0]},`,
        `${b.traveller?.name ?? b.contactName ?? "A colleague"} would like to book ${b.title} for ${money(b.total)}.`,
        ...(why.length ? [`Outside your travel policy: ${why.join("; ")}`] : []),
        "Prices can change until it is approved, so please decide soon.",
      ],
      { label: "Review the request", href: `${appUrl()}/corporate/approvals` },
      `Booking reference ${b.ref}`,
    );
    await sendMail(p.email, `Approval needed · ${b.ref} · ${b.title}`, html, text).catch((e) => console.error(`[approval] couldn't tell ${p.id} about ${b.ref}:`, (e as Error).message));
  }
}

/** Tells the traveller what came of their request. A booked or refunded trip has its own email already. */
export async function tellDecision(bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b) return;
  const send = (subject: string, heading: string, paras: string[]) => sendBookingNote(b.id, subject, heading, paras);
  if (b.status === "REJECTED") {
    await send("Trip not approved", "Your trip wasn't approved", [`Your request for ${b.title} was turned down.`, ...(b.approvalNote ? [`Note from your approver: ${b.approvalNote}`] : []), "Nothing was booked or charged."]);
  } else if (b.status === "DRAFT" && b.approvedAt) {
    await send("Trip approved, payment needed", "Your trip is approved", [`${b.title} is approved. It isn't booked yet: please open it and pay ${money(b.total)} to finish.`, "Fares can change until it is paid."]);
  } else if (b.status === "DRAFT") {
    await send("Trip price changed", "Your trip needs another look", [`${b.title} was approved, but its price changed before we could book it. It now costs ${money(b.total)}.`, "Please open it, check the new total and send it again. Nothing was booked or charged."]);
  } else if (b.status === "PAYMENT_FAILED") {
    await send("Trip approved, but not booked yet", "Your trip isn't booked yet", [`${b.title} was approved, but we couldn't book it: ${forCustomer(b.failureReason) ?? "something went wrong"}`, "Please open it to try again. Nothing was charged."]);
  }
}
