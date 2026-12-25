"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { afterReply } from "@/lib/after-reply";
import { tellDecision } from "@/lib/booking/approval-mail";
import { approveBooking, BookingError, rejectBooking } from "@/lib/booking/service";

const schema = z.object({
  bookingId: z.string().min(1).max(64),
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(500).optional().default(""),
  seen: z.string().min(1).max(200),
  returnTo: z.enum(["/corporate", "/corporate/approvals"]).catch("/corporate/approvals"),
});

/** Approve or reject a pending corporate booking. Approvers may act only on their direct reports; admins on anyone in the company. */
export async function decideApprovalAction(fd: FormData) {
  const user = await requireCorporate(["CORP_ADMIN", "CORP_APPROVER"]);
  const parsed = schema.safeParse({ bookingId: fd.get("bookingId"), decision: fd.get("decision"), note: fd.get("note") ?? "", seen: fd.get("seen"), returnTo: fd.get("returnTo") });
  if (!parsed.success) redirect("/corporate/approvals?error=invalid");
  const { bookingId, decision, note, seen, returnTo } = parsed.data;

  const b = await db.booking.findFirst({ where: { id: bookingId, companyId: user.companyId! }, include: { traveller: true, user: true } });
  if (!b) redirect(`${returnTo}?error=notfound`);
  const subject = b.traveller ?? b.user;
  const allowed = user.role === "CORP_ADMIN" || (subject?.approverId === user.id && subject.id !== user.id);
  if (!allowed) redirect(`${returnTo}?error=forbidden`);
  if (decision === "approve" && [b.userId, b.travellerUserId, b.submittedById].includes(user.id)) redirect(`${returnTo}?error=self`);
  if (b.status !== "PENDING_APPROVAL") redirect(`${returnTo}?error=decided`);

  try {
    if (decision === "approve") await approveBooking(b.id, user.id, note || undefined, seen);
    else await rejectBooking(b.id, user.id, note || undefined);
    await afterReply("approval-mail", () => tellDecision(b.id));
  } catch (e) {
    if (e instanceof BookingError && e.code === "FARE_CHANGED") await afterReply("approval-mail", () => tellDecision(b.id));
    if (e instanceof BookingError) redirect(`${returnTo}?error=${e.code === "SELF_APPROVAL" ? "self" : e.code === "FARE_CHANGED" ? "changed" : e.code === "LOCKED" ? "edited" : "decided"}`);
    console.error("approval failed", e);
    redirect(`${returnTo}?error=server`);
  }
  revalidatePath("/corporate", "layout");
  redirect(`${returnTo}?decided=${b.id}`);
}
