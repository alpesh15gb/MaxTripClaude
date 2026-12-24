import { BadgeCheck, Headset, Lock, Zap } from "lucide-react";

/** Two-panel layout used by customer login and signup. */
export function AuthCard({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="container-page py-8 sm:py-14">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-ink-100 bg-white shadow-lift lg:grid-cols-2">
        <div className="hero-mesh relative hidden flex-col justify-between p-10 text-white lg:flex">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent-300">MaxTravel account</p>
            <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight">All your trips, tickets and refunds in one place.</h2>
          </div>
          <ul className="space-y-4">
            {[
              { i: <Zap className="h-4 w-4" />, t: "Faster checkout with saved details" },
              { i: <BadgeCheck className="h-4 w-4" />, t: "Member-only offers and early sale access" },
              { i: <Headset className="h-4 w-4" />, t: "Manage, cancel or change bookings anytime" },
              { i: <Lock className="h-4 w-4" />, t: "Secure connection, and your data is never sold" },
            ].map((x) => (
              <li key={x.t} className="flex items-center gap-3 text-sm text-white/85">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-accent-300 ring-1 ring-white/15">{x.i}</span>
                {x.t}
              </li>
            ))}
          </ul>
        </div>
        <div className="p-6 sm:p-10">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">{title}</h1>
          <p className="mt-1 text-sm text-ink-500">{sub}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
