"use server";
import { redirect } from "next/navigation";
import { destroySession } from "@/lib/auth";
import { forgetGuestBookings } from "@/lib/booking/guest-access";
import { dropChatCookie } from "@/lib/livechat/cookie";
import { safeNext } from "@/lib/site/safe-next";

export async function logoutAction(fd: FormData) {
  await destroySession();
  // Whoever uses this browser next shouldn't find bookings that were opened or made in it, or read the chat.
  await forgetGuestBookings();
  await dropChatCookie();
  redirect(safeNext(fd.get("next")) ?? "/");
}
