// Rooms grouped by room type; each meal / refund option is its own row with a Reserve button.
import { BedDouble, Check, Maximize2, Users, BadgeCheck, CircleX, Flame, X } from "lucide-react";
import { roomInclusions } from "@/lib/hotels/text";
import type { RoomOption } from "@/lib/providers/types";
import { RoomPhoto } from "./room-photo";
import { StartBookingButton } from "@/components/checkout/start-booking-button";
import { cn, fmtDate, money } from "@/lib/format";

function cancelText(o: RoomOption) {
  if (!o.refundable) return "Non-refundable";
  if (!o.freeCancelUntil) return "Refundable, cancellation charges may apply";
  const day = /^\d{4}-\d{2}-\d{2}/.test(o.freeCancelUntil) ? fmtDate(o.freeCancelUntil.slice(0, 10), { day: "numeric", month: "short" }) : o.freeCancelUntil;
  return `Free cancellation till ${day}`;
}

export interface PricedRoom {
  room: RoomOption;
  total: number; // sell, whole stay
  perNight: number; // sell, per room per night
}

export function RoomList({ rooms, hotelId, searchJson, nights, roomsCount, art }: { rooms: PricedRoom[]; hotelId: string; searchJson: string; nights: number; roomsCount: number; art: number }) {
  const groups = new Map<string, PricedRoom[]>();
  for (const r of rooms) groups.set(r.room.roomName, [...(groups.get(r.room.roomName) ?? []), r]);
  const cheapestId = [...rooms].sort((a, b) => a.total - b.total)[0]?.room.id;
  let gi = 0;
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([name, opts]) => {
        const first = opts[0].room;
        const idx = gi++;
        return (
          <article key={name} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
            <div className="grid md:grid-cols-[240px_1fr]">
              <div className="border-b border-ink-100 p-4 md:border-b-0 md:border-r">
                <RoomPhoto photos={opts.find((o) => o.room.photos?.length)?.room.photos} name={name} art={(art + idx * 5 + 2) % 16} />
                <h3 className="mt-3 text-base font-bold text-ink-900">{name}</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-ink-600">
                  {first.bed && (
                    <li className="flex items-center gap-2">
                      <BedDouble className="h-4 w-4 text-ink-400" /> {first.bed}
                    </li>
                  )}
                  {first.sizeSqft && (
                    <li className="flex items-center gap-2">
                      <Maximize2 className="h-4 w-4 text-ink-400" /> {first.sizeSqft} sq ft
                    </li>
                  )}
                  <li className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-ink-400" /> Sleeps up to {first.maxGuests}
                  </li>
                </ul>
              </div>
              <ul className="divide-y divide-ink-100">
                {opts.map(({ room: o, total, perNight }) => (
                  <li key={o.id} className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-ink-900">{o.meal}</p>
                        {o.id === cheapestId && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">Best price</span>}
                      </div>
                      <p className={cn("mt-1 flex items-center gap-1.5 text-sm font-medium", o.refundable ? "text-emerald-700" : "text-ink-500")}>
                        {o.refundable ? <BadgeCheck className="h-4 w-4" /> : <CircleX className="h-4 w-4" />}
                        {cancelText(o)}
                      </p>
                      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
                        {roomInclusions(o.inclusions).map(({ text, no }) => (
                          <li key={text} className={cn("flex items-center gap-1", no && "text-ink-400")}>
                            {no ? <X className="h-3.5 w-3.5" aria-label="Not included" /> : <Check className="h-3.5 w-3.5 text-emerald-600" />} {text}
                          </li>
                        ))}
                      </ul>
                      {o.left != null && o.left <= 5 && (
                        <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                          <Flame className="h-3.5 w-3.5" /> Only {o.left} left at this price
                        </p>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-4 sm:flex-col sm:items-end">
                      <div className="sm:text-right">
                        <p className="text-xl font-extrabold text-ink-900 tabular">{money(perNight)}</p>
                        <p className="text-xs text-ink-500">per night{roomsCount > 1 ? " per room" : ""}</p>
                        <p className="text-xs font-medium text-ink-600 tabular">
                          {money(total)} for {nights} night{nights > 1 ? "s" : ""}
                          {roomsCount > 1 ? `, ${roomsCount} rooms` : ""}
                        </p>
                      </div>
                      <StartBookingButton
                        fields={{ product: "HOTEL", search: searchJson, hotelId, optionId: o.id }}
                        className="w-36"
                        pendingText="Reserving…"
                        ariaLabel={`Reserve ${name}, ${o.meal}`}
                      >
                        Reserve
                      </StartBookingButton>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        );
      })}
    </div>
  );
}
