import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { PolicyForm } from "@/components/corporate/policy-form";
import { PageHeader } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Travel policy" };

export default async function PolicyPage() {
  const user = await requireCorporate();
  const editable = user.role === "CORP_ADMIN";
  const p = user.company.policy;
  const initial = {
    maxCabin: p?.maxCabin ?? "ECONOMY",
    maxFlightFare: p?.maxFlightFare ?? 15000,
    maxHotelPerNight: p?.maxHotelPerNight ?? 7000,
    maxHotelStars: p?.maxHotelStars ?? 4,
    minAdvanceDays: p?.minAdvanceDays ?? 3,
    approvalMode: p?.approvalMode ?? "OUT_OF_POLICY",
    allowedCabTypes: (p?.allowedCabTypes ?? "HATCHBACK,SEDAN,SUV").split(",").filter(Boolean),
    insuranceMandatory: p?.insuranceMandatory ?? false,
  };
  return (
    <div className="mx-auto max-w-5xl animate-fade-up">
      <PageHeader
        title="Travel policy"
        sub={editable ? "Set the rules once. Every booking is checked against them, and anything outside goes for approval." : `The rules ${user.company.name} has set for business travel.`}
      />
      {!editable && (
        <Alert tone="info" className="mb-5">
          <span className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" /> Only your travel admin can change this policy.{" "}
            {initial.approvalMode === "ALWAYS" ? "Every trip goes to your approver before it's booked." : initial.approvalMode === "NEVER" ? "Trips outside it are still booked straight away." : "You can still book outside it — the trip goes to your approver first."}
          </span>
        </Alert>
      )}
      <PolicyForm initial={initial} editable={editable} />
    </div>
  );
}
