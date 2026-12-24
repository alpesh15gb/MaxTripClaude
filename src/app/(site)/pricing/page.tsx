import { permanentRedirect } from "next/navigation";

/** Payment gateways ask for a pricing page at an obvious address. Ours is Pricing and fees. */
export default function PricingPage() {
  permanentRedirect("/fees");
}
