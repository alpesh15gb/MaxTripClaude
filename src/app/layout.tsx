import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MaxTravel · Flights, Hotels, Cabs & Travel Insurance", template: "%s · MaxTravel" },
  description: "Book flights, hotels, cabs and travel insurance in minutes with MaxTravel. Clear prices, instant confirmation, 24x7 support.",
  icons: { icon: "/favicon.svg" },
};
export const viewport: Viewport = { themeColor: "#341d85", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
