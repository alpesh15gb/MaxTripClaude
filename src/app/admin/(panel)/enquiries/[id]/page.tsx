import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { ENQUIRY_KIND_LABEL, detailRows, type EnquiryInput } from "@/lib/enquiry";
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABEL } from "@/lib/enquiry-options";
import { addEnquiryNoteAction, setEnquiryStatusAction } from "@/lib/admin/actions/enquiries";
import { ActionForm } from "@/components/admin/client";
import { Dl, PageHeader, Panel } from "@/components/admin/ui";
import { EnquiryBadge } from "@/components/admin/enquiry-badge";
import { Button } from "@/components/ui";
import { cn } from "@/lib/format";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Enquiry" };

type Note = { at: string; by: string; text: string };
const parse = <T,>(s: string, d: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

export default async function EnquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const e = await db.enquiry.findUnique({ where: { id } });
  if (!e) notFound();
  const input = { ...parse<Record<string, unknown>>(e.details, {}), kind: e.kind, name: e.name, phone: e.phone, email: e.email, city: e.city ?? undefined } as unknown as EnquiryInput;
  const notes = parse<Note[]>(e.notes, []).slice().reverse();
  const wa = `https://wa.me/91${e.phone}`;

  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref("/admin/enquiries"), label: "Enquiries" }}
        title={`${ENQUIRY_KIND_LABEL[e.kind] ?? "Tour package"} ${e.kind === "BOOKING" ? "request" : "enquiry"} · ${e.name}`}
        sub={
          <>
            <span className="font-mono">{e.ref}</span> · received {fmtDateTime(e.createdAt)}
          </>
        }
        actions={<EnquiryBadge status={e.status} />}
      />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Panel title="What they asked for" sub={e.summary}>
            <Dl items={detailRows(input).map(([k, v]) => [k, v] as [string, string])} />
            {input.kind === "BOOKING" && (
              <Link href={adminHref(`/admin/bookings/${input.bookingId}`)} className="mt-4 inline-block text-sm font-semibold text-brand-600 hover:text-brand-700">
                Open the trip they picked
              </Link>
            )}
          </Panel>
          <Panel title="Call notes" sub="Visible to admins only">
            <ActionForm action={addEnquiryNoteAction} fields={{ id: e.id }} className="space-y-3">
              <textarea name="text" rows={3} maxLength={1000} placeholder="What did you discuss? What did you quote?" className="block w-full rounded-xl border border-ink-200 p-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/15" />
              <Button type="submit" size="sm">
                Add note
              </Button>
            </ActionForm>
            {notes.length > 0 && (
              <ol className="mt-5 space-y-3 border-t border-ink-100 pt-4">
                {notes.map((n, i) => (
                  <li key={i} className="text-sm">
                    <p className="whitespace-pre-wrap text-ink-800">{n.text}</p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {n.by} · {fmtDateTime(n.at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Customer">
            <p className="text-base font-bold text-ink-900">{e.name}</p>
            {e.city && <p className="text-sm text-ink-500">{e.city}</p>}
            <div className="mt-4 grid gap-2">
              <a href={`tel:+91${e.phone}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700">
                <Phone className="h-4 w-4" /> Call +91 {e.phone}
              </a>
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
              <a href={`mailto:${e.email}?subject=${encodeURIComponent(`Your enquiry ${e.ref}`)}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50">
                <Mail className="h-4 w-4" /> {e.email}
              </a>
            </div>
          </Panel>
          <Panel title="Status">
            <div className="grid grid-cols-2 gap-2">
              {ENQUIRY_STATUSES.map((s) => (
                <ActionForm key={s} action={setEnquiryStatusAction} fields={{ id: e.id, status: s }}>
                  <button
                    type="submit"
                    disabled={e.status === s}
                    className={cn(
                      "h-10 w-full rounded-xl px-3 text-sm font-semibold ring-1 transition",
                      e.status === s ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink-700 ring-ink-200 hover:bg-ink-50",
                    )}
                  >
                    {ENQUIRY_STATUS_LABEL[s]}
                  </button>
                </ActionForm>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
