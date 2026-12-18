"use client";
import { useState } from "react";
import { Images } from "lucide-react";
import { Picture } from "@/components/art";
import type { HotelPhoto } from "@/lib/providers/types";
import { PhotoViewer } from "./hotel-gallery";

/** A room type's photo; tapping it opens all of that room's photos. Draws a picture only in sample mode. */
export function RoomPhoto({ photos, name, art }: { photos?: HotelPhoto[]; name: string; art: number }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!photos?.length || failed) return <Picture variant={art} alt={name} className="h-36 rounded-xl md:h-32" />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="group relative block h-36 w-full overflow-hidden rounded-xl bg-ink-100 md:h-32" aria-label={`See photos of ${name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[0].thumb} alt={photos[0].caption || name} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
        {photos.length > 1 && (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-xs font-semibold text-white">
            <Images className="h-3.5 w-3.5" aria-hidden /> {photos.length}
          </span>
        )}
      </button>
      {open && <PhotoViewer photos={photos} name={name} start={0} onClose={() => setOpen(false)} />}
    </>
  );
}
