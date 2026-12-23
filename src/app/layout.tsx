import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ChatButton } from "@/components/site/chat-button";
import { siteUrl } from "@/lib/site/url";

export async function generateMetadata(): Promise<Metadata> {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: "MaxTravel · Flights, Hotels, Cabs & Travel Insurance", template: "%s · MaxTravel" },
    description: "Book flights, hotels, cabs and travel insurance in minutes with MaxTravel. Clear prices, instant confirmation, and a real travel desk in Secunderabad.",
    ...(google ? { verification: { google } } : {}),
  };
}
export const viewport: Viewport = { themeColor: "#341d85", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh">
        {children}
        <ChatButton />
      </body>
    </html>
  );
}
