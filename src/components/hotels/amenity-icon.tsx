import {
  Baby,
  Briefcase,
  CircleCheck,
  CircleParking,
  Clock,
  ConciergeBell,
  Dumbbell,
  Plane,
  PawPrint,
  Shirt,
  Sparkles,
  Building2,
  Umbrella,
  UtensilsCrossed,
  Waves,
  Wifi,
  Wine,
  type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  "Free Wi-Fi": Wifi,
  Pool: Waves,
  Spa: Sparkles,
  Gym: Dumbbell,
  Restaurant: UtensilsCrossed,
  Bar: Wine,
  "Airport shuttle": Plane,
  Parking: CircleParking,
  "Room service": ConciergeBell,
  "Kids' club": Baby,
  "Beach access": Umbrella,
  "Business centre": Briefcase,
  Rooftop: Building2,
  "Pet friendly": PawPrint,
  "24h front desk": Clock,
  Laundry: Shirt,
};

export function AmenityIcon({ name, className }: { name: string; className?: string }) {
  const I = MAP[name] ?? CircleCheck;
  return <I className={className ?? "h-4 w-4"} aria-hidden />;
}
