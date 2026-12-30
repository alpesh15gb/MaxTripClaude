import { Alert } from "@/components/ui";
import { fmtDate } from "@/lib/format";

/** Says so when the date in the link couldn't be used and another one is shown. */
export function DateNotice({ asked, used, what }: { asked?: string; used: string; what: string }) {
  if (!asked || asked === used) return null;
  return (
    <Alert tone="warning" className="mb-4" title="We changed the date">
      The {what} date in this link has passed or isn&apos;t a real date, so you&apos;re seeing {fmtDate(used)}. Pick another date above.
    </Alert>
  );
}
