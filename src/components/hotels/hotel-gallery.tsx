"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { Picture } from "@/components/art";
import type { HotelPhoto } from "@/lib/providers/types";

// Hotel photos: a mosaic on desktop and a swipeable strip on phones, both opening a full-screen viewer
// with arrows, keyboard, swipe and a thumbnail strip. Images load lazily, except the first.

export function HotelGallery({ photos, name, art, fallback }: { photos: HotelPhoto[]; name: string; art: number; fallback: number[] }) {
  const [open, setOpen] = useState<number | null>(null);

  if (!photos.length) {
    // No supplier photos (test mode): the illustrated mosaic.
    return (
      <div className="relative -mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 scrollbar-none md:mx-0 md:grid md:h-[420px] md:grid-cols-4 md:grid-rows-2 md:overflow-hidden md:rounded-3xl md:px-0">
        {(fallback.length ? fallback : [art]).slice(0, 5).map((v, i) => (
          <Picture key={i} variant={v} alt={`${name} photo ${i + 1}`} className={`h-56 w-[85%] shrink-0 snap-center rounded-2xl md:h-auto md:w-auto md:rounded-none ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`} />
        ))}
      </div>
    );
  }

  const tiles = photos.slice(0, 5);
  return (
    <>
      <div className="relative mt-3">
        {/* Phones: swipe through every photo */}
        <div className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 scrollbar-none md:hidden">
          {photos.map((p, i) => (
            <button key={p.url} type="button" onClick={() => setOpen(i)} className="relative h-56 w-[85%] shrink-0 snap-center overflow-hidden rounded-2xl bg-ink-100" aria-label={`Open photo ${i + 1} of ${photos.length}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i === 0 ? p.url : p.thumb} alt={p.caption || `${name} photo ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} decoding="async" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
        {/* Desktop: mosaic of five */}
        <div className={`hidden h-[420px] gap-2 overflow-hidden rounded-3xl md:grid ${tiles.length >= 5 ? "grid-cols-4 grid-rows-2" : tiles.length >= 3 ? "grid-cols-3 grid-rows-2" : tiles.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {tiles.map((p, i) => (
            <button
              key={p.url}
              type="button"
              onClick={() => setOpen(i)}
              className={`group relative overflow-hidden bg-ink-100 ${i === 0 && tiles.length >= 3 ? "col-span-2 row-span-2" : ""}`}
              aria-label={`Open photo ${i + 1} of ${photos.length}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i === 0 ? p.url : p.thumb} alt={p.caption || `${name} photo ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} decoding="async" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
            </button>
          ))}
        </div>
        {photos.length > 1 && (
          <button type="button" onClick={() => setOpen(0)} className="absolute bottom-3 right-3 inline-flex h-10 items-center gap-2 rounded-xl bg-white/95 px-3 text-sm font-semibold text-ink-900 shadow-soft hover:bg-white">
            <Images className="h-4 w-4" aria-hidden /> All {photos.length} photos
          </button>
        )}
      </div>
      {open !== null && <PhotoViewer photos={photos} name={name} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function PhotoViewer({ photos, name, start, onClose }: { photos: HotelPhoto[]; name: string; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const touch = useRef<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const go = useCallback((d: number) => setI((n) => (n + d + photos.length) % photos.length), [photos.length]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", key);
    };
  }, [go, onClose]);

  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [i]);

  const p = photos[i];
  return (
    <div role="dialog" aria-modal="true" aria-label={`${name} photos`} className="fixed inset-0 z-[80] flex flex-col bg-black/95 text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-sm font-semibold">
          {i + 1} / {photos.length}
          {p.caption ? <span className="ml-3 font-normal text-white/70">{p.caption}</span> : null}
        </span>
        <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10" aria-label="Close photos">
          <X className="h-6 w-6" />
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={p.url} src={p.url} alt={p.caption || `${name} photo ${i + 1}`} className="max-h-full max-w-full select-none object-contain" draggable={false} />
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} className="absolute left-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:grid" aria-label="Previous photo">
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button type="button" onClick={() => go(1)} className="absolute right-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:grid" aria-label="Next photo">
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div ref={strip} className="flex gap-2 overflow-x-auto px-4 py-3 scrollbar-none">
          {photos.map((t, n) => (
            <button key={t.url} data-i={n} type="button" onClick={() => setI(n)} className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg ring-2 ${n === i ? "ring-white" : "opacity-60 ring-transparent hover:opacity-100"}`} aria-label={`Photo ${n + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.thumb} alt={t.caption || `${name} photo ${n + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
