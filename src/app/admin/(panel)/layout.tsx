import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { navCounts } from "@/lib/admin/queries";
import { AdminShell } from "@/components/admin/shell";
import { Toaster } from "@/components/admin/client";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · MaxTravel Admin" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const counts = await navCounts();
  return (
    <AdminShell user={{ name: user.name, email: user.email }} counts={counts}>
      {children}
      <Toaster />
    </AdminShell>
  );
}
