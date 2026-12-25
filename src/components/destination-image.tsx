"use client";
import { useEffect, useRef, useState } from "react";
import { Art } from "@/components/art";
import { photoSrcSet } from "@/lib/site/destination-photos";
import { cn } from "@/lib/format";

/** A real photo of the place, lazy loaded in WebP at the size the screen needs. The drawn scenery
 * shows underneath while it loads, and stays if the photo can't be fetched. */
export function DestinationImage({ code, art, name, sizes, priority, className }: { code: string; art: number; name: string; sizes: string; priority?: boolean; className?: string }) {
  const srcSet = photoSrcSet(code);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  // The photo is in the server-rendered HTML, so it can finish loading before React attaches onLoad.
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? "ok" : "failed");
  }, []);
  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      <Art variant={art} label={name} />
      {srcSet && state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={`/destination-photo/${code}?w=800`}
          srcSet={srcSet}
          sizes={sizes}
          alt={name}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setState("ok")}
          onError={() => setState("failed")}
          className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-500", state === "ok" ? "opacity-100" : "opacity-0")}
        />
      )}
    </div>
  );
}
