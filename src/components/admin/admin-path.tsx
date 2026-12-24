"use client";
import { createContext, useContext, type ReactNode } from "react";

const AdminBase = createContext("/admin");

/** Tells the admin's client components where the panel answers (see lib/admin/path.ts). */
export function AdminPathProvider({ base, children }: { base: string; children: ReactNode }) {
  return <AdminBase.Provider value={base}>{children}</AdminBase.Provider>;
}

/** adminHref() for client components. */
export function useAdminHref() {
  const base = useContext(AdminBase);
  return (path: string) => base + path.slice("/admin".length);
}
