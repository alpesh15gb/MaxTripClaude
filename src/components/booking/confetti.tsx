// Lightweight CSS-only confetti burst for the confirmed booking hero (respects reduced motion).
const COLORS = ["#ff7b3e", "#ffcaa9", "#8b70ff", "#cfc7ff", "#34d399", "#fde68a", "#ffffff"];

export function Confetti({ pieces = 36 }: { pieces?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <style>{`
        @keyframes mt-confetti { 0% { transform: translate3d(0,-20px,0) rotate(0deg); opacity: 0; } 8% { opacity: 1; } 100% { transform: translate3d(var(--dx), 340px, 0) rotate(var(--rot)); opacity: 0; } }
        .mt-confetti { position: absolute; top: 0; animation: mt-confetti var(--dur) cubic-bezier(.2,.6,.4,1) var(--delay) both; }
        @media (prefers-reduced-motion: reduce) { .mt-confetti { animation: none; display: none; } }
      `}</style>
      {Array.from({ length: pieces }).map((_, i) => {
        const left = (i * 37) % 100;
        const w = 6 + (i % 3) * 2;
        const style = {
          left: `${left}%`,
          width: w,
          height: i % 2 ? w : w * 0.45,
          background: COLORS[i % COLORS.length],
          borderRadius: i % 4 === 0 ? 999 : 2,
          "--dx": `${((i * 53) % 120) - 60}px`,
          "--rot": `${(i * 97) % 720}deg`,
          "--dur": `${2.2 + (i % 5) * 0.35}s`,
          "--delay": `${(i % 9) * 0.08}s`,
        } as React.CSSProperties;
        return <span key={i} className="mt-confetti" style={style} />;
      })}
    </div>
  );
}
