import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The picture shown when a MaxTravel link is shared (WhatsApp, Facebook, X, LinkedIn) and in some
// search features. Drawn once at build time.
export const alt = "MaxTravel: flights, hotels, cabs and holidays from Secunderabad, Hyderabad";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), "public/brand/maxtravel-logo-white.png"));
  const src = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #1d0f52 0%, #341d85 55%, #5c31ee 100%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={480} height={88} style={{ width: 480, height: 88, objectFit: "contain", alignSelf: "flex-start" }} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.5 }}>Flights, hotels, cabs and holidays</div>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.08, color: "#ffa371" }}>at clear prices</div>
          <div style={{ marginTop: 28, fontSize: 32, color: "rgba(255,255,255,0.8)" }}>A real travel desk in Secunderabad, Hyderabad · 9 AM–9 PM daily</div>
        </div>
        <div style={{ fontSize: 28, color: "rgba(255,255,255,0.7)" }}>maxtravel.in</div>
      </div>
    ),
    size,
  );
}
