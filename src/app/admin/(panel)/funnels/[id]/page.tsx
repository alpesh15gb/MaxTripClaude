import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ExternalLink, Laptop, Mail, Phone, Smartphone, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDateTime, minutesToDuration, money, timeAgo } from "@/lib/format";
import { getSettings } from "@/lib/pricing";
import { appUrl, recoveryMessage, resumePath } from "@/lib/admin/recovery";
import { PRODUCT_SINGULAR, STAGES, STAGE_LABEL, stageRank } from "@/lib/admin/constants";
import { CopyButton } from "@/components/admin/client";
import { Dl, PageHeader, Panel, ProductIcon, StageDots, StatusBadge } from "@/components/admin/ui";
import { Badge } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Journey" };

export default async function JourneyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const s = await db.funnelSession.findUnique({ where: { id }, include: { events: { orderBy: { createdAt: "desc" }, take: 200 } } });
  if (!s) notFound();
  s.events.reverse(); // the newest 200, oldest first
  const [booking, settings, user] = await Promise.all([
    s.bookingId ? db.booking.findUnique({ where: { id: s.bookingId }, select: { id: true, ref: true, status: true, total: true } }) : null,
    getSettings(),
    s.userId ? db.user.findUnique({ where: { id: s.userId }, select: { id: true, role: true } }) : null,
  ]);
  const msg = recoveryMessage(s, settings["brand.supportPhone"]);
  const resume = appUrl() + resumePath(s);
  const reached = s.completed ? STAGES.length - 1 : stageRank(s.stage);
  const mins = Math.round((s.updatedAt.getTime() - s.startedAt.getTime()) / 60000);

  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref("/admin/funnels"), label: "Abandoned carts" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {s.name ?? s.email ?? "Anonymous visitor"}
            {s.completed ? <Badge tone="positive">Booked</Badge> : <Badge tone="attention">Left at: {STAGE_LABEL[s.stage]}</Badge>}
          </span>
        }
        sub={`${PRODUCT_SINGULAR[s.product]} journey · started ${fmtDateTime(s.startedAt)} · last active ${timeAgo(s.updatedAt)}`}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Panel title="Progress">
            <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {STAGES.map((st, i) => (
                <li key={st} className="flex flex-col gap-2">
                  <span className={cn("h-1.5 rounded-full", i <= reached ? (s.completed ? "bg-emerald-500" : i === reached ? "bg-accent-500" : "bg-brand-500") : "bg-ink-100")} />
                  <span className={cn("text-xs", i <= reached ? "font-semibold text-ink-800" : "text-ink-400")}>{STAGE_LABEL[st]}</span>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel title="What they looked at" action={<ProductIcon product={s.product} />}>
            <Dl
              cols={2}
              items={[
                ["Search", s.searchLabel ?? "—"],
                ["Last item", s.itemLabel ?? "Didn't pick one"],
                ["Price shown", s.itemPrice != null ? money(s.itemPrice) : "—"],
                ["Furthest step", <StageDots key="d" stage={s.stage} completed={s.completed} />],
              ]}
            />
            {booking && (
              <Link href={adminHref(`/admin/bookings/${booking.id}`)} className="mt-4 flex items-center justify-between rounded-xl border border-ink-100 px-3 py-2.5 text-sm hover:bg-ink-50">
                <span>
                  <span className="block font-mono font-semibold text-ink-900">{booking.ref}</span>
                  <span className="block text-xs text-ink-500">{money(booking.total)}</span>
                </span>
                <StatusBadge status={booking.status} />
              </Link>
            )}
          </Panel>

          <Panel title="Event timeline" sub={s.events.length ? `${s.events.length} step${s.events.length === 1 ? "" : "s"} over ${minutesToDuration(Math.max(0, mins))}` : `Active for ${minutesToDuration(Math.max(0, mins))}`}>
            {s.events.length === 0 ? (
              <ol className="space-y-4 text-sm">
                <li className="flex gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">1</span>
                  <span className="pt-1">
                    <span className="block font-semibold text-ink-900">Journey started</span>
                    <span className="block text-xs text-ink-400">{fmtDateTime(s.startedAt)}</span>
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white", s.completed ? "bg-emerald-500" : "bg-accent-500")}>{reached + 1}</span>
                  <span className="pt-1">
                    <span className="block font-semibold text-ink-900">{STAGE_LABEL[s.stage]}</span>
                    <span className="block text-xs text-ink-400">{fmtDateTime(s.updatedAt)} · step-by-step events weren&apos;t recorded for this journey</span>
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="relative space-y-5 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-ink-100">
                {s.events.map((e, i) => {
                  const last = i === s.events.length - 1;
                  const prev = i ? s.events[i - 1].createdAt : null;
                  const gap = prev ? Math.round((e.createdAt.getTime() - prev.getTime()) / 60000) : 0;
                  return (
                    <li key={e.id} className="relative flex gap-4">
                      <span
                        className={cn(
                          "relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ring-4 ring-white",
                          e.stage === "COMPLETED" ? "bg-emerald-500 text-white" : last && !s.completed ? "bg-accent-500 text-white" : "bg-brand-50 text-brand-700",
                        )}
                      >
                        {stageRank(e.stage) + 1}
                      </span>
                      <div className="min-w-0 flex-1 pt-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                          <p className="text-sm font-semibold text-ink-900">{STAGE_LABEL[e.stage] ?? e.stage}</p>
                          <p className="text-xs text-ink-400 tabular">
                            {fmtDateTime(e.createdAt)}
                            {gap > 0 ? ` · +${minutesToDuration(gap)}` : ""}
                          </p>
                        </div>
                        {e.detail && <p className="mt-0.5 text-sm text-ink-600">{e.detail}</p>}
                        {last && !s.completed && <p className="mt-1 text-xs font-semibold text-accent-600">Left here — no further activity</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Win them back" sub="Copy and send from your own WhatsApp or email. Nothing is sent from here.">
            <pre className="whitespace-pre-wrap rounded-xl bg-ink-50 p-4 font-sans text-sm leading-relaxed text-ink-700">{msg}</pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={msg} label="Copy message" toastText="Recovery message copied" primary className="h-10 flex-1 justify-center" />
              <CopyButton text={resume} label="Copy link" toastText="Resume link copied" className="h-10" />
            </div>
            <a href={resumePath(s)} target="_blank" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
              Preview the resume link <ExternalLink className="h-3 w-3" />
            </a>
          </Panel>

          <Panel title="Shopper">
            <div className="space-y-3 text-sm">
              <p className="flex items-center gap-2.5 text-ink-700">
                <UserRound className="h-4 w-4 text-ink-400" /> {s.name ?? "Name not given"}
              </p>
              <p className="flex items-center gap-2.5 text-ink-700">
                <Mail className="h-4 w-4 text-ink-400" /> {s.email ? <a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a> : "No email yet"}
              </p>
              <p className="flex items-center gap-2.5 text-ink-700">
                <Phone className="h-4 w-4 text-ink-400" /> {s.phone ? <a href={`tel:${s.phone}`} className="hover:underline">{s.phone}</a> : "No phone yet"}
              </p>
              <p className="flex items-center gap-2.5 text-ink-700">
                {s.device === "Mobile" ? <Smartphone className="h-4 w-4 text-ink-400" /> : <Laptop className="h-4 w-4 text-ink-400" />} {s.device ?? "Unknown device"}
              </p>
            </div>
            {user?.role === "CUSTOMER" && (
              <Link href={adminHref(`/admin/customers/${user.id}`)} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
                Customer profile <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </Panel>


        </div>
      </div>
    </div>
  );
}
