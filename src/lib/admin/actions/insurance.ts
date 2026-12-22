"use server";
import { db } from "@/lib/db";
import { PLAN_IDS, type RateCard } from "@/lib/providers/tripsafe/plans";
import { RATE_CARD_KEY } from "@/lib/providers/tripsafe";
import { saveSettings } from "../audit";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";

export type RateFormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;

const num = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? NaN : Number(v);
};

/** Saves the TripSafe rate card (Setting "tripsafe.rateCard"). */
export async function saveRateCardAction(_p: RateFormState, fd: FormData): Promise<RateFormState> {
  try {
    const admin = await assertAdmin();
    const errors: Record<string, string> = {};
    const bandCount = Number(fd.get("bandCount") ?? 0);
    const ageCount = Number(fd.get("ageCount") ?? 0);

    const bands: number[] = [];
    for (let i = 0; i < bandCount; i++) {
      const b = num(fd, `band.${i}`);
      if (!Number.isInteger(b) || b < 1 || b > 365) errors[`band.${i}`] = "1 to 365 days";
      else if (i > 0 && b <= bands[i - 1]) errors[`band.${i}`] = "Must be longer than the band before";
      bands.push(b);
    }

    const prices = {} as RateCard["prices"];
    for (const p of PLAN_IDS) {
      prices[p] = [];
      for (let i = 0; i < bandCount; i++) {
        const v = num(fd, `price.${p}.${i}`);
        if (!Number.isFinite(v) || v <= 0 || v > 500000) errors[`price.${p}.${i}`] = "Enter a price";
        prices[p].push(Math.round(v));
      }
    }

    const ageLoading: RateCard["ageLoading"] = [];
    for (let i = 0; i < ageCount; i++) {
      const upTo = num(fd, `age.${i}.upTo`);
      const pct = num(fd, `age.${i}.pct`);
      if (!Number.isInteger(upTo) || upTo < 1 || upTo > 100) errors[`age.${i}.upTo`] = "1 to 100";
      else if (i > 0 && upTo <= ageLoading[i - 1].upTo) errors[`age.${i}.upTo`] = "Must be older than the row before";
      if (!Number.isFinite(pct) || pct < 0 || pct > 500) errors[`age.${i}.pct`] = "0 to 500";
      ageLoading.push({ upTo, pct });
    }

    if (Object.keys(errors).length) return { ok: false, errors, message: "Some values need fixing. They're marked below." };

    const card: RateCard = { confirmed: fd.get("confirmed") === "on", bands, prices, ageLoading, updatedAt: new Date().toISOString() };
    const value = JSON.stringify(card);
    await db.$transaction((tx) => saveSettings(tx, admin, "insurance-rates", card.confirmed ? "TripSafe rates (confirmed)" : "TripSafe rates (draft)", { [RATE_CARD_KEY]: value }));
    refreshAdmin("/admin/insurance");
    return {
      ok: true,
      message: card.confirmed ? "Rates saved. Customers now see these prices." : "Rates saved as a draft. Live mode keeps insurance hidden until you confirm them.",
    };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
