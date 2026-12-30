import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { navCounts } from "@/lib/admin/queries";
import { adminAppMetadata } from "@/lib/admin/app";
import { adminBase } from "@/lib/admin/path";
import { AdminPathProvider } from "@/components/admin/admin-path";
import { AdminShell } from "@/components/admin/shell";
import { Toaster } from "@/components/admin/client";

export const generateMetadata = (): Metadata => ({ title: { default: "Admin", template: "%s · MaxTravel Admin" }, robots: { index: false }, ...adminAppMetadata() });
export const dynamic = "force-dynamic";

// This check only decides what the frame shows. Next.js renders pages alongside their layout and can
// render a page without it, so every page.tsx here must call requireAdmin() itself before reading data.
// tests/admin-pages-guard.test.ts fails if one doesn't.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const counts = await navCounts();
  return (
    <AdminPathProvider base={adminBase()}>
      <AdminShell user={{ name: user.name, email: user.email }} counts={counts}>
        {children}
        <Toaster />
      </AdminShell>
    </AdminPathProvider>
  );
}
