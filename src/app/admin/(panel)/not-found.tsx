import { SearchX } from "lucide-react";
import { LinkButton } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-ink-100 bg-white p-8 text-center shadow-soft">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">
        <SearchX className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-lg font-bold text-ink-900">We couldn&apos;t find that</h1>
      <p className="mt-1 text-sm text-ink-500">It may have been deleted, or the link is wrong.</p>
      <LinkButton href={adminHref("/admin")} className="mt-5">
        Back to dashboard
      </LinkButton>
    </div>
  );
}
