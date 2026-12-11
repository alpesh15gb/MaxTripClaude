"use client";
// Original illustrated scenery used for destinations and sandbox hotels (no stock photos needed).
// 16 variants: 6 scene types x curated palettes, all vector so they stay crisp and load instantly.
import { useId } from "react";
import { cn } from "@/lib/format";

type Scene = "beach" | "mountain" | "city" | "desert" | "lake" | "palms";
const P = [
  { scene: "beach", sky: ["#ffb38a", "#ff7b8f"], sun: "#fff1c7", a: "#2aa3b8", b: "#1b6f8f", c: "#f7d9a3" },
  { scene: "city", sky: ["#8b70ff", "#ffb38a"], sun: "#fff4dc", a: "#4d24d1", b: "#341d85", c: "#1d0f52" },
  { scene: "city", sky: ["#ffcf8a", "#ff6f61"], sun: "#fff6e0", a: "#5c31ee", b: "#3f1fa8", c: "#1d0f52" },
  { scene: "palms", sky: ["#a5f3c8", "#5eead4"], sun: "#fffbe6", a: "#15803d", b: "#166534", c: "#0f3d2a" },
  { scene: "desert", sky: ["#ffd3b0", "#ff9eb1"], sun: "#fff3d6", a: "#f59e7a", b: "#e0715a", c: "#b9533f" },
  { scene: "lake", sky: ["#c4b5fd", "#fbcfe8"], sun: "#fff7ed", a: "#7c6cf0", b: "#5b4bd6", c: "#f8fafc" },
  { scene: "mountain", sky: ["#bae6fd", "#e0e7ff"], sun: "#ffffff", a: "#6377c9", b: "#3b4a8f", c: "#1e2a5a" },
  { scene: "palms", sky: ["#fde68a", "#fca5a5"], sun: "#fffbeb", a: "#0f766e", b: "#115e59", c: "#134e4a" },
  { scene: "city", sky: ["#fda4af", "#c4b5fd"], sun: "#fff1f2", a: "#6d28d9", b: "#4c1d95", c: "#2e1065" },
  { scene: "beach", sky: ["#fed7aa", "#fda4af"], sun: "#fffbeb", a: "#0ea5b7", b: "#0e7490", c: "#fde5b8" },
  { scene: "city", sky: ["#fcd34d", "#fb7185"], sun: "#fff7ed", a: "#9333ea", b: "#6b21a8", c: "#3b0764" },
  { scene: "mountain", sky: ["#fde68a", "#c7d2fe"], sun: "#fffbeb", a: "#7c87d6", b: "#4f5aa8", c: "#2a3170" },
  { scene: "desert", sky: ["#93c5fd", "#fde68a"], sun: "#ffffff", a: "#fbbf77", b: "#f59e0b", c: "#b45309" },
  { scene: "city", sky: ["#5eead4", "#a78bfa"], sun: "#f0fdfa", a: "#0f766e", b: "#134e4a", c: "#042f2e" },
  { scene: "lake", sky: ["#fdba74", "#f472b6"], sun: "#fff7ed", a: "#c2410c", b: "#9a3412", c: "#fde7d1" },
  { scene: "palms", sky: ["#99f6e4", "#bef264"], sun: "#fefce8", a: "#16a34a", b: "#15803d", c: "#14532d" },
] as const;

function SceneShapes({ scene, p, id }: { scene: Scene; p: (typeof P)[number]; id: string }) {
  switch (scene) {
    case "beach":
      return (
        <>
          <path d="M0 210 Q100 195 200 208 T400 205 V300 H0Z" fill={p.a} />
          <path d="M0 230 Q120 218 220 232 T400 228 V300 H0Z" fill={p.b} opacity="0.9" />
          <path d="M0 262 Q140 240 280 258 T400 252 V300 H0Z" fill={p.c} />
          <g transform="translate(300 262)" fill="#2b2f4a" opacity="0.85">
            <path d="M0 0 C4 -40 10 -70 22 -100" stroke="#2b2f4a" strokeWidth="5" fill="none" strokeLinecap="round" />
            <path d="M22 -100 C0 -110 -24 -100 -34 -88 C-14 -98 4 -98 22 -100Z" />
            <path d="M22 -100 C40 -116 64 -112 74 -100 C54 -106 38 -104 22 -100Z" />
            <path d="M22 -100 C30 -126 50 -134 62 -132 C44 -124 32 -112 22 -100Z" />
            <path d="M22 -100 C6 -124 -14 -128 -26 -122 C-8 -118 8 -110 22 -100Z" />
          </g>
          <path d="M60 236 l18 0 l-9 -10z" fill="#ffffff" opacity="0.8" />
        </>
      );
    case "mountain":
      return (
        <>
          <path d="M-10 230 L90 110 L150 170 L230 80 L320 180 L410 120 V300 H-10Z" fill={p.a} />
          <path d="M230 80 L255 108 L242 104 L230 116 L218 102 L205 110Z" fill="#fff" opacity="0.9" />
          <path d="M90 110 L108 132 L96 128 L86 138 L78 126Z" fill="#fff" opacity="0.85" />
          <path d="M-10 250 L70 180 L160 240 L260 160 L360 230 L410 200 V300 H-10Z" fill={p.b} />
          <path d="M-10 300 V262 Q100 240 200 262 T410 258 V300Z" fill={p.c} />
          {[40, 70, 330, 360, 380].map((x, i) => (
            <path key={i} d={`M${x} 280 l10 -30 l10 30z`} fill={p.c} opacity="0.9" />
          ))}
        </>
      );
    case "city":
      return (
        <>
          {[[10, 150, 40], [55, 120, 30], [90, 170, 45], [140, 95, 34], [180, 140, 50], [235, 110, 28], [268, 160, 42], [315, 128, 36], [355, 150, 50]].map(([x, h, w], i) => (
            <rect key={i} x={x} y={300 - h - 60} width={w} height={h + 60} rx="3" fill={i % 2 ? p.b : p.a} opacity={0.75 + (i % 3) * 0.08} />
          ))}
          <path d="M157 145 L157 115 L161 105 L165 115 L165 145Z" fill={p.b} />
          {Array.from({ length: 22 }).map((_, i) => (
            <rect key={i} x={20 + ((i * 47) % 360)} y={170 + ((i * 29) % 90)} width="5" height="7" rx="1" fill="#fff6c9" opacity="0.7" />
          ))}
          <path d="M0 300 V262 Q200 250 400 262 V300Z" fill={p.c} />
        </>
      );
    case "desert":
      return (
        <>
          <path d="M0 220 Q90 170 190 214 T400 200 V300 H0Z" fill={p.a} />
          <path d="M0 248 Q130 205 250 246 T400 236 V300 H0Z" fill={p.b} />
          <path d="M0 276 Q160 248 300 274 T400 270 V300 H0Z" fill={p.c} />
          <g fill="#3b2a2a" opacity="0.7" transform="translate(250 228)">
            <ellipse cx="0" cy="0" rx="14" ry="7" />
            <rect x="-10" y="4" width="2.5" height="12" />
            <rect x="7" y="4" width="2.5" height="12" />
            <path d="M12 -3 q8 -10 6 -18" stroke="#3b2a2a" strokeWidth="3" fill="none" />
            <ellipse cx="0" cy="-6" rx="5" ry="5" />
          </g>
        </>
      );
    case "lake":
      return (
        <>
          <rect x="0" y="210" width="400" height="90" fill={p.a} opacity="0.55" />
          <g fill={p.c}>
            <rect x="120" y="150" width="160" height="62" rx="2" />
            <path d="M170 150 Q200 98 230 150Z" />
            <rect x="198" y="88" width="4" height="16" />
            <rect x="110" y="128" width="18" height="84" rx="2" />
            <rect x="272" y="128" width="18" height="84" rx="2" />
            <path d="M107 128 Q119 110 131 128Z" />
            <path d="M269 128 Q281 110 293 128Z" />
          </g>
          {[140, 165, 190, 215, 240].map((x) => (
            <path key={x} d={`M${x} 212 v-26 q8 -10 16 0 v26z`} fill={p.b} opacity="0.55" />
          ))}
          <g opacity="0.35" transform="translate(0 424) scale(1 -1)">
            <rect x="120" y="150" width="160" height="62" fill={p.c} />
            <path d="M170 150 Q200 98 230 150Z" fill={p.c} />
          </g>
          <rect x="0" y="210" width="400" height="90" fill={`url(#${id}-water)`} />
        </>
      );
    case "palms":
    default:
      return (
        <>
          <path d="M0 230 Q200 214 400 232 V300 H0Z" fill={p.a} opacity="0.5" />
          <path d="M0 252 Q200 238 400 254 V300 H0Z" fill={p.b} opacity="0.75" />
          <path d="M120 262 q40 10 80 0 l-10 8 h-60z" fill="#3b2a2a" opacity="0.75" />
          {[40, 330, 370].map((x, i) => (
            <g key={x} transform={`translate(${x} 270) scale(${i ? 0.8 : 1})`} fill={p.c}>
              <path d="M0 0 C-2 -50 6 -90 16 -120" stroke={p.c} strokeWidth="6" fill="none" strokeLinecap="round" />
              <path d="M16 -120 C-6 -132 -30 -124 -40 -110 C-18 -120 0 -120 16 -120Z" />
              <path d="M16 -120 C38 -136 62 -130 72 -116 C50 -124 34 -124 16 -120Z" />
              <path d="M16 -120 C24 -146 46 -152 58 -150 C40 -142 28 -132 16 -120Z" />
              <path d="M16 -120 C2 -144 -20 -148 -32 -140 C-12 -138 4 -130 16 -120Z" />
            </g>
          ))}
          <path d="M0 300 V276 Q200 264 400 278 V300Z" fill={p.c} />
        </>
      );
  }
}

export function Art({ variant = 0, className, label }: { variant?: number; className?: string; label?: string }) {
  const p = P[((variant % P.length) + P.length) % P.length];
  const uid = useId().replace(/:/g, "");
  const id = `art${variant}-${uid}`;
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className={cn("block h-full w-full", className)} role="img" aria-label={label ?? "Illustration"}>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.sky[0]} />
          <stop offset="1" stopColor={p.sky[1]} />
        </linearGradient>
        <radialGradient id={`${id}-sun`}>
          <stop offset="0" stopColor={p.sun} />
          <stop offset="1" stopColor={p.sun} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.15" />
          <stop offset="1" stopColor="#000" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#${id}-sky)`} />
      <circle cx={p.scene === "city" ? 300 : 110} cy="95" r="80" fill={`url(#${id}-sun)`} />
      <circle cx={p.scene === "city" ? 300 : 110} cy="95" r="28" fill={p.sun} />
      <g fill="#fff" opacity="0.55">
        <ellipse cx="250" cy="60" rx="34" ry="8" />
        <ellipse cx="275" cy="54" rx="20" ry="9" />
        <ellipse cx="60" cy="140" rx="26" ry="6" />
      </g>
      <SceneShapes scene={p.scene as Scene} p={p} id={id} />
    </svg>
  );
}

/** Shows a real image when the supplier provides one, otherwise the illustration. */
export function Picture({ src, variant, alt, className }: { src?: string; variant: number; alt: string; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-ink-100", className)}>
      <Art variant={variant} label={alt} />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </div>
  );
}
