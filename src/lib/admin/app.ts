import type { Metadata } from "next";
import { adminHref } from "@/lib/admin/path";

// Lets the admin panel be put on a phone's Home Screen. An iPhone only allows notifications from there. The manifest
// answers under the panel's own address, because it names it.
export const adminAppMetadata = (): Metadata => ({
  manifest: adminHref("/admin/app.webmanifest"),
  appleWebApp: { capable: true, title: "Max Admin", statusBarStyle: "default" },
  icons: { apple: "/brand/app/admin-180.png" },
});
