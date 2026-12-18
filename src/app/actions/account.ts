"use server";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { deleteSavedTraveller } from "@/lib/saved-travellers";

export async function removeSavedTravellerAction(fd: FormData) {
  const user = await currentUser();
  if (!user) return;
  await deleteSavedTraveller(user.id, String(fd.get("id") ?? ""));
  revalidatePath("/account");
}
