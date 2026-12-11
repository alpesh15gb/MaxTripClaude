"use server";
import { redirect } from "next/navigation";
import { destroySession } from "@/lib/auth";

export async function logoutAction(fd: FormData) {
  await destroySession();
  const to = String(fd.get("next") ?? "/");
  redirect(to.startsWith("/") ? to : "/");
}
