"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, MessageSquarePlus, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/format";
import { decideApprovalAction } from "@/app/corporate/_actions/approvals";

function Buttons({ choice, setChoice, stack }: { choice: string; setChoice: (c: string) => void; stack: boolean }) {
  const { pending } = useFormStatus();
  const base = cn("inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition disabled:opacity-60", stack ? "h-11 w-full" : "h-10");
  return (
    <>
      <button type="submit" name="decision" value="approve" onClick={() => setChoice("approve")} disabled={pending} className={cn(base, "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700")}>
        {pending && choice === "approve" ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" />}
        {pending && choice === "approve" ? "Approving & booking…" : "Approve"}
      </button>
      <button type="submit" name="decision" value="reject" onClick={() => setChoice("reject")} disabled={pending} className={cn(base, "border border-ink-200 bg-white text-rose-700 hover:border-rose-200 hover:bg-rose-50")}>
        {pending && choice === "reject" ? <Spinner className="h-4 w-4" /> : <X className="h-4 w-4" />}
        Reject
      </button>
    </>
  );
}

/** Approve / reject controls for one pending booking. `stack` lays them out full-width for a side panel. */
export function ApprovalButtons({ bookingId, seen, returnTo, className, stack = false, compact = false }: { bookingId: string; /** Which version of the trip is on this page. */ seen: string; returnTo: "/corporate" | "/corporate/approvals"; className?: string; stack?: boolean; compact?: boolean }) {
  const [note, setNote] = useState(false);
  const [choice, setChoice] = useState("");
  const noteToggle = !note && !compact && (
    <button type="button" onClick={() => setNote(true)} className={cn("inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-ink-500 hover:text-ink-800", stack ? "mx-auto" : "mr-auto sm:mr-0")}>
      <MessageSquarePlus className="h-4 w-4" /> Add a note
    </button>
  );
  return (
    <form action={decideApprovalAction} className={cn("w-full", className)}>
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="returnTo" value={returnTo} />
      {note && (
        <textarea
          name="note"
          rows={2}
          maxLength={500}
          autoFocus
          placeholder="Note for the traveller (optional), e.g. reason for rejecting"
          aria-label="Note for the traveller"
          className="mb-2 block w-full rounded-xl border border-ink-200 px-3 py-2 text-sm placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
        />
      )}
      {stack ? (
        <div className="flex flex-col gap-2">
          <Buttons choice={choice} setChoice={setChoice} stack />
          {noteToggle}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {noteToggle}
          <Buttons choice={choice} setChoice={setChoice} stack={false} />
        </div>
      )}
    </form>
  );
}
