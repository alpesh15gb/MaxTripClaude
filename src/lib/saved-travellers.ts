import "server-only";
import { db } from "@/lib/db";
import type { Traveller } from "@/lib/booking/types";

// Travellers a signed-in customer chose to save at checkout, offered as one-tap picks next time.

export interface SavedPick {
  id: string;
  title: string;
  firstName: string;
  lastName: string;
  type: Traveller["type"];
  dob?: string;
  gender?: string;
  nationality?: string;
  passportNo?: string;
  passportExpiry?: string;
}

const clean = (s?: string | null) => (s ?? "").trim();
const key = (t: { firstName: string; lastName: string }) => `${clean(t.firstName).toLowerCase()}|${clean(t.lastName).toLowerCase()}`;

export async function savedTravellers(userId: string): Promise<SavedPick[]> {
  const rows = await db.savedTraveller.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take: 30 });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    firstName: r.firstName,
    lastName: r.lastName,
    type: (r.type as Traveller["type"]) || "ADULT",
    dob: r.dob ?? undefined,
    gender: r.gender ?? undefined,
    nationality: r.nationality ?? undefined,
    passportNo: r.passportNo ?? undefined,
    passportExpiry: r.passportExpiry ?? undefined,
  }));
}

/** Saves (or updates, matched by name) the travellers from a checkout. */
export async function saveTravellers(userId: string, list: Traveller[]) {
  const existing = await db.savedTraveller.findMany({ where: { userId } });
  const byKey = new Map(existing.map((e) => [key(e), e]));
  for (const t of list) {
    if (!clean(t.firstName) || !clean(t.lastName)) continue;
    const data = {
      title: clean(t.title),
      firstName: clean(t.firstName),
      lastName: clean(t.lastName),
      type: t.type,
      dob: clean(t.dob) || null,
      gender: clean(t.gender) || null,
      nationality: clean(t.nationality) || null,
      passportNo: clean(t.passportNo) || null,
      passportExpiry: clean(t.passportExpiry) || null,
    };
    const prev = byKey.get(key(t));
    if (prev) {
      // Keep details saved earlier when this checkout didn't ask for them.
      await db.savedTraveller.update({
        where: { id: prev.id },
        data: { ...data, dob: data.dob ?? prev.dob, gender: data.gender ?? prev.gender, nationality: data.nationality ?? prev.nationality, passportNo: data.passportNo ?? prev.passportNo, passportExpiry: data.passportExpiry ?? prev.passportExpiry },
      });
    } else if (byKey.size < 30) {
      const row = await db.savedTraveller.create({ data: { ...data, userId } });
      byKey.set(key(t), row);
    }
  }
}

export async function deleteSavedTraveller(userId: string, id: string) {
  await db.savedTraveller.deleteMany({ where: { id, userId } });
}
