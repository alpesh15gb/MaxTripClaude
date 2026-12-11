import "server-only";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";

/** Every admin mutation re-checks the role (server actions are public endpoints). */
export async function assertAdmin() {
  const u = await currentUser();
  if (!u || u.role !== "ADMIN") throw new Error("Your admin session has expired. Please sign in again.");
  return u;
}

export function refreshAdmin(...paths: string[]) {
  for (const p of paths) revalidatePath(p);
  revalidatePath("/admin", "layout");
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
