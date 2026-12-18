import { Plane } from "lucide-react";
import type { HotelAbout } from "@/lib/providers/types";

// "About this stay" from the supplier's sectioned description: headline, then each section with its heading,
// then nearby places as a distance list and the nearest airports.

const Paras = ({ text }: { text: string }) => (
  <>
    {text.split("\n").map((t, i) => (
      <p key={i} className="mt-1.5 leading-relaxed text-ink-600">
        {t}
      </p>
    ))}
  </>
);

export function AboutStay({ about }: { about: HotelAbout }) {
  const short = about.sections.filter((s) => s.key === "languages" || s.key === "payments" || s.key === "ratings");
  const long = about.sections.filter((s) => !short.includes(s));
  return (
    <div className="mt-2">
      {about.headline && <p className="text-base font-semibold text-ink-900">{about.headline}</p>}
      <div className="mt-2 space-y-5">
        {long.map((s) => (
          <div key={s.key}>
            <h3 className="text-sm font-bold text-ink-900">{s.title}</h3>
            <Paras text={s.text} />
          </div>
        ))}
      </div>
      {(about.attractions.length > 0 || about.airports.length > 0) && (
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          {about.attractions.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-ink-900">What's nearby</h3>
              <ul className="mt-2 divide-y divide-ink-100 text-sm">
                {about.attractions.slice(0, 10).map((a) => (
                  <li key={a.name} className="flex justify-between gap-3 py-1.5">
                    <span className="text-ink-700">{a.name}</span>
                    <span className="shrink-0 tabular-nums text-ink-500">{a.distance}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {about.airports.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-ink-900">Nearest airports</h3>
              <ul className="mt-2 divide-y divide-ink-100 text-sm">
                {about.airports.map((a) => (
                  <li key={a.name} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="flex items-center gap-2 text-ink-700">
                      <Plane className="h-3.5 w-3.5 text-brand-600" aria-hidden /> {a.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-500">{a.distance}</span>
                  </li>
                ))}
              </ul>
              {about.airportNote && <p className="mt-2 text-xs text-ink-500">{about.airportNote}</p>}
            </div>
          )}
        </div>
      )}
      {short.length > 0 && (
        <dl className="mt-6 grid gap-3 rounded-xl bg-ink-50 p-4 text-sm sm:grid-cols-2">
          {short.map((s) => (
            <div key={s.key}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">{s.title}</dt>
              <dd className="mt-0.5 text-ink-800">{s.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
