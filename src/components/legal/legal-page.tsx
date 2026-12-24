import Link from "next/link";
import { FileWarning } from "lucide-react";
import { LEGAL_PAGES, LEGAL_UPDATED, legalApproved } from "@/lib/legal/seller";

export interface LegalSection {
  title: string;
  /** An address for links from other pages, such as "cookies" for /privacy#cookies. */
  id?: string;
  body: React.ReactNode;
}

/** Shared layout for the policy pages: title, a contents list, numbered sections and links to the others. */
export async function LegalPage({ path, title, intro, sections }: { path: string; title: string; intro: React.ReactNode; sections: LegalSection[] }) {
  const approved = await legalApproved();
  return (
    <div className="container-page max-w-3xl py-10 sm:py-14">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-600">Policies</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-ink-500">Last updated {LEGAL_UPDATED}</p>
      {!approved && (
        <p className="mt-5 flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Draft for review. This page has not been approved yet and may change before launch.
        </p>
      )}
      <div className="mt-6 space-y-3 leading-relaxed text-ink-700">{intro}</div>

      <nav aria-label="On this page" className="mt-8 rounded-2xl border border-ink-100 bg-ink-50/60 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">On this page</p>
        <ol className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
          {sections.map((s, i) => (
            <li key={s.title}>
              <a href={`#${s.id ?? `s${i + 1}`}`} className="font-medium text-ink-700 hover:text-brand-700">{i + 1}. {s.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-10 space-y-10">
        {sections.map((s, i) => (
          <section key={s.title} id={s.id ?? `s${i + 1}`} className="scroll-mt-24">
            <h2 className="text-xl font-bold text-ink-900">{i + 1}. {s.title}</h2>
            <div className="legal-body mt-3 space-y-3 leading-relaxed text-ink-700 [&_a]:font-semibold [&_a]:text-brand-700 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">{s.body}</div>
          </section>
        ))}
      </div>

      <nav aria-label="Other policies" className="mt-14 border-t border-ink-100 pt-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">Other policies</p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LEGAL_PAGES.filter(([, href]) => href !== path).map(([label, href]) => (
            <li key={href}><Link href={href} className="font-semibold text-ink-600 hover:text-brand-700">{label}</Link></li>
          ))}
          <li><Link href="/contact" className="font-semibold text-ink-600 hover:text-brand-700">Contact us</Link></li>
        </ul>
      </nav>
    </div>
  );
}

/** The contact block every policy ends with. */
export function ContactBlock({ s }: { s: { legalName: string; address: string; phone: string; email: string; hours: string; registeredAddress?: string | null; gstin: string | null; pan?: string | null; cin: string | null } }) {
  return (
    <address className="not-italic">
      <span className="block font-semibold text-ink-900">{s.legalName}</span>
      <span className="block">{s.address}</span>
      {s.registeredAddress && <span className="block">Registered office: {s.registeredAddress}</span>}
      <span className="block">Phone: {s.phone} ({s.hours})</span>
      <span className="block">Email: <a href={`mailto:${s.email}`}>{s.email}</a></span>
      {s.gstin && <span className="block">GSTIN: {s.gstin}</span>}
      {s.pan && <span className="block">PAN: {s.pan}</span>}
      {s.cin && <span className="block">CIN: {s.cin}</span>}
    </address>
  );
}

/** Who handles complaints. The name shows once it is entered in admin Settings; until then the page gives
 * the contact details without naming anyone. */
export function GrievanceBlock({ s }: { s: { grievanceName: string | null; grievanceTitle: string; grievanceEmail: string; grievancePhone: string; grievanceHours: string } }) {
  return (
    <>
      <address className="not-italic">
        {s.grievanceName && <span className="block font-semibold text-ink-900">{s.grievanceName}</span>}
        <span className="block">{s.grievanceName && !/grievance/i.test(s.grievanceTitle) ? `${s.grievanceTitle} and grievance officer` : "Grievance officer"}</span>
        <span className="block">Email: <a href={`mailto:${s.grievanceEmail}`}>{s.grievanceEmail}</a></span>
        <span className="block">Phone: <a href={`tel:${s.grievancePhone.replace(/[^\d+]/g, "")}`}>{s.grievancePhone}</a></span>
        <span className="block">Hours: {s.grievanceHours}</span>
      </address>
      <p className="mt-3">We acknowledge every complaint within 48 hours and aim to resolve it within one month.</p>
    </>
  );
}
