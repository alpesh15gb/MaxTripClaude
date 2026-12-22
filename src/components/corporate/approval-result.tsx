import { forCustomer } from "@/lib/site/customer-text";
import Link from "next/link";
import { Alert } from "@/components/ui";
import type { User } from "@prisma/client";
import { bookingScope, isManager } from "@/lib/corporate/data";
import { db } from "@/lib/db";
import { money } from "@/lib/format";

const ERRORS: Record<string, string> = {
  invalid: "That request couldn't be read. Please try again.",
  notfound: "We couldn't find that booking in your company.",
  forbidden: "You can only decide on requests from people who report to you. Ask your travel admin for help.",
  self: "You can't approve a trip you booked or are travelling on. Another travel admin or approver has to.",
  changed: "The price of this trip changed, so it wasn't booked. The traveller has to check the new total and send it again.",
  edited: "This trip changed after you opened the page. Please check its details and total below, then decide again.",
  decided: "This request has already been decided by someone else.",
  server: "Something went wrong on our side. Please try again in a moment.",
};

/** Banner shown after an approve/reject, read back from the booking itself so it always reflects what really happened. */
export async function ApprovalResult({ user, decided, error }: { user: Pick<User, "id" | "role" | "companyId">; decided?: string; error?: string }) {
  if (error) return <Alert tone="error" className="mb-5">{ERRORS[error] ?? ERRORS.server}</Alert>;
  if (!decided) return null;
  const b = await db.booking.findFirst({ where: { AND: [{ id: decided }, isManager(user.role) ? { companyId: user.companyId! } : bookingScope(user)] }, include: { company: true, traveller: true } });
  if (!b) return null;
  const who = b.traveller?.name ?? b.contactName ?? "the traveller";
  const link = (
    <Link href={`/booking/${b.id}`} className="font-semibold underline underline-offset-2">
      View booking {b.ref}
    </Link>
  );
  if (b.status === "CONFIRMED")
    return (
      <Alert tone="success" title={`Approved and booked${b.pnr ? `: PNR ${b.pnr}` : ""}`} className="mb-5">
        {b.title} for {who}. {money(b.total)} was charged to your company {b.company?.billingMode === "CREDIT" ? "credit line" : "wallet"}. {link}
      </Alert>
    );
  if (b.status === "PENDING_PAYMENT")
    return (
      <Alert tone="success" title="Approved and paid. Confirmation in progress" className="mb-5">
        {b.title} for {who}. {forCustomer(b.failureReason) ?? "The supplier is confirming it"}; it will show as confirmed once that's done. {link}
      </Alert>
    );
  if (b.status === "PAYMENT_FAILED")
    return (
      <Alert tone="warning" title="Approved, but not booked yet" className="mb-5">
        {b.failureReason === "Insufficient wallet balance"
          ? `Your company wallet doesn't have enough balance for ${money(b.total)}. Top up the wallet, then the traveller can retry from their booking.`
          : forCustomer(b.failureReason) ?? "Payment could not be completed."}{" "}
        {link}
      </Alert>
    );
  if (b.status === "FAILED")
    return (
      <Alert tone="error" title="Approved, but the supplier couldn't confirm" className="mb-5">
        {forCustomer(b.failureReason) ?? "The booking failed at the supplier."} Any amount charged has been refunded to your company. {link}
      </Alert>
    );
  if (b.status === "REJECTED")
    return (
      <Alert tone="info" title={`Request ${b.ref} rejected`} className="mb-5">
        {b.failureReason && b.failureReason !== "Rejected by approver" ? `${who} can see your decision and your note: “${b.failureReason}”` : `${who} can see your decision on their trips page.`}
      </Alert>
    );
  if (b.approvedAt)
    return (
      <Alert tone="success" title="Approved" className="mb-5">
        {who} can now complete payment for {b.title}. {link}
      </Alert>
    );
  return null;
}
