import "server-only";
import { cookies } from "next/headers";

// Opens the customer's own chat. Kept apart from the visitor id, so ending a chat or signing out can drop it.
const NAME = process.env.NODE_ENV === "production" ? "__Host-mt_chat" : "mt_chat";

export const readChatCookie = async () => (await cookies()).get(NAME)?.value;
export const setChatCookie = async (token: string) =>
  (await cookies()).set(NAME, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
/** Set empty rather than deleted: a __Host- cookie is only replaced by one with the same attributes. */
export const dropChatCookie = async () =>
  (await cookies()).set(NAME, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
