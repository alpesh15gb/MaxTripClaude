import { currentUser, CORP_ROLES, type Role } from "@/lib/auth";
import { adminHref } from "@/lib/admin/path";
import { HeaderShell, type HeaderUser } from "./header-shell";

export async function SiteHeader() {
  const u = await currentUser();
  const user: HeaderUser | null = u
    ? {
        name: u.name,
        email: u.email,
        role: u.role,
        corporate: CORP_ROLES.includes(u.role as Role) && !!u.companyId,
        adminHref: u.role === "ADMIN" ? adminHref("/admin") : undefined,
        companyName: u.company?.name ?? null,
      }
    : null;
  return <HeaderShell user={user} />;
}
