"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";

export type PolicyState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string> } | undefined;

const CABS = ["HATCHBACK", "SEDAN", "SUV", "PREMIUM", "TEMPO"] as const;
const num = (min: number, max: number, msg: string) => z.coerce.number({ message: msg }).min(min, msg).max(max, msg);

const schema = z.object({
  maxCabin: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]),
  maxFlightFare: num(500, 1_000_000, "Enter an amount between ₹500 and ₹10,00,000."),
  maxHotelPerNight: num(500, 500_000, "Enter an amount between ₹500 and ₹5,00,000."),
  maxHotelStars: z.coerce.number().int().min(1).max(5),
  minAdvanceDays: num(0, 90, "Enter between 0 and 90 days.").pipe(z.number().int("Use whole days.")),
  approvalMode: z.enum(["ALWAYS", "OUT_OF_POLICY", "NEVER"]),
  allowedCabTypes: z.array(z.enum(CABS)).min(1, "Allow at least one cab type."),
  insuranceMandatory: z.boolean(),
});

export async function savePolicyAction(_: PolicyState, fd: FormData): Promise<PolicyState> {
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const parsed = schema.safeParse({
    maxCabin: fd.get("maxCabin"),
    maxFlightFare: String(fd.get("maxFlightFare") ?? "").replace(/[,₹\s]/g, ""),
    maxHotelPerNight: String(fd.get("maxHotelPerNight") ?? "").replace(/[,₹\s]/g, ""),
    maxHotelStars: fd.get("maxHotelStars"),
    minAdvanceDays: fd.get("minAdvanceDays"),
    approvalMode: fd.get("approvalMode"),
    allowedCabTypes: fd.getAll("allowedCabTypes").map(String),
    insuranceMandatory: fd.get("insuranceMandatory") === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const data = { ...parsed.data, allowedCabTypes: parsed.data.allowedCabTypes.join(",") };
  await db.travelPolicy.upsert({ where: { companyId: admin.companyId! }, update: data, create: { companyId: admin.companyId!, ...data } });
  revalidatePath("/corporate", "layout");
  return { ok: true };
}
