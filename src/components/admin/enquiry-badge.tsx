import { Badge, type Tone } from "@/components/ui/badge";
import { ENQUIRY_STATUS_LABEL, type EnquiryStatus } from "@/lib/enquiry-options";

const TONE: Record<string, Tone> = { NEW: "accent", CONTACTED: "info", QUOTED: "brand", BOOKED: "positive", CLOSED: "neutral" };

export function EnquiryBadge({ status }: { status: string }) {
  return (
    <Badge tone={TONE[status] ?? "neutral"} dot className="whitespace-nowrap">
      {ENQUIRY_STATUS_LABEL[status as EnquiryStatus] ?? status}
    </Badge>
  );
}
