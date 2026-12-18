import { BedDouble, CarTaxiFront, TreePalm, Plane, ShieldCheck, Stamp, type LucideProps } from "lucide-react";

const ICONS = { flights: Plane, hotels: BedDouble, cabs: CarTaxiFront, insurance: ShieldCheck, tours: TreePalm, visa: Stamp, TOUR: TreePalm, VISA: Stamp, FLIGHT: Plane, HOTEL: BedDouble, CAB: CarTaxiFront, INSURANCE: ShieldCheck } as const;

export function ProductIcon({ product, ...p }: { product: keyof typeof ICONS | string } & LucideProps) {
  const Icon = ICONS[product as keyof typeof ICONS] ?? Plane;
  return <Icon aria-hidden {...p} />;
}
