"use server";
import { redirect } from "next/navigation";
import { destroySession } from "@/lib/auth";
import { safeNext } from "@/lib/site/safe-next";

export async function logoutAction(fd: FormData) {
  await destroySession();
  redirect(safeNext(fd.get("next")) ?? "/");
}
