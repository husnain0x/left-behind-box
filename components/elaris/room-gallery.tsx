"use client";

import Image from "next/image";
import useEmblaCarousel from "embla-carousel-react";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface GalleryImage {
  imageUrl: string;
  altText: string;
  caption: string | null;
}

export function RoomGallery({ images }: { images: GalleryImage[] }) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: images.length > 1 });
  const [selectedIndex, setSelectedIndex] = useState(0);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi, onSelect]);

  return (
    <div className="space-y-3" role="region" aria-roledescription="carousel" aria-label="Suite image gallery">
      <div className="relative overflow-hidden rounded-md border border-[#D4AF37]/25 bg-[#121212]">
        <div ref={emblaRef} className="overflow-hidden">
          <div className="flex">
            {images.map((img, idx) => (
              <div key={`${img.imageUrl}-${idx}`} className="relative flex-[0_0_100%] aspect-[16/9]">
                <Image
                  src={img.imageUrl}
                  alt={img.altText}
                  fill
                  priority={idx === 0}
                  sizes="(max-width: 1024px) 100vw, 66vw"
                  className="object-cover"
                />
                {img.caption && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#080808]/90 via-[#080808]/50 to-transparent px-5 py-4">
                    <p className="text-xs sm:text-sm text-[#F8F4E9]/90">{img.caption}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => emblaApi?.scrollPrev()}
              aria-label="Previous suite photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#0D0D0D]/80 border border-[#D4AF37]/40 text-[#F8F4E9] inline-flex items-center justify-center hover:bg-[#D4AF37] hover:text-[#0D0D0D] transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => emblaApi?.scrollNext()}
              aria-label="Next suite photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#0D0D0D]/80 border border-[#D4AF37]/40 text-[#F8F4E9] inline-flex items-center justify-center hover:bg-[#D4AF37] hover:text-[#0D0D0D] transition-colors"
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {images.map((img, idx) => (
            <button
              key={`thumb-${idx}`}
              type="button"
              onClick={() => emblaApi?.scrollTo(idx)}
              aria-label={`View photo ${idx + 1}: ${img.altText}`}
              className={`relative h-16 w-28 shrink-0 overflow-hidden rounded border transition-all ${
                selectedIndex === idx
                  ? "border-[#D4AF37] ring-1 ring-[#D4AF37]"
                  : "border-white/15 opacity-60 hover:opacity-100"
              }`}
            >
              <Image src={img.imageUrl} alt="" fill sizes="120px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
