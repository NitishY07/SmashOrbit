"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { VENUE_AREA } from "@/lib/config";
import pickleballPhoto from "@/public/venue/pickleball.jpg";

type Item = {
  slug: string;
  label: string;
  alt: string;
  wide?: boolean;
} & ({ kind: "video"; src: string; poster: string } | { kind: "image"; src: StaticImageData });

// To change these, replace the files in public/venue/ (keep the same names)
// or edit this list.
const ITEMS: Item[] = [
  {
    slug: "football",
    label: "Football",
    kind: "video",
    src: "/venue/football.mp4",
    poster: "/venue/football-poster.jpg",
    alt: "A small-sided football game on the floodlit turf",
    wide: true,
  },
  {
    slug: "badminton",
    label: "Badminton",
    kind: "video",
    src: "/venue/badminton.mp4",
    poster: "/venue/badminton-poster.jpg",
    alt: "Doubles games on the indoor badminton courts",
  },
  {
    slug: "pickleball",
    label: "Pickleball",
    kind: "image",
    src: pickleballPhoto,
    alt: "The indoor pickleball court with its net set up",
  },
];

/** Plays silently while on screen, pauses when scrolled away. Respects reduced motion. */
function InViewVideo({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    video.muted = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="none"
      aria-label={alt}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

export function VenueGallery({ activeSlugs }: { activeSlugs: string[] }) {
  return (
    <section aria-labelledby="venue-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h2 id="venue-heading" className="font-display text-2xl font-extrabold sm:text-3xl">
          Where you&rsquo;ll play
        </h2>
        <p className="text-sm text-mist">Football, badminton and pickleball in {VENUE_AREA}.</p>
      </div>

      <ul className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:scroll-px-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-[2fr_1fr_1fr] lg:overflow-visible lg:px-0 lg:pb-0">
        {ITEMS.map((item) => {
          const bookable = activeSlugs.includes(item.slug);
          const media =
            item.kind === "video" ? (
              <InViewVideo src={item.src} poster={item.poster} alt={item.alt} />
            ) : (
              <Image
                src={item.src}
                alt={item.alt}
                fill
                placeholder="blur"
                sizes="(min-width: 1024px) 270px, 45vw"
                className="object-cover"
              />
            );
          const caption = (
            <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-navy-950/90 via-navy-950/40 to-transparent px-4 pb-3 pt-10">
              <span className="font-display text-lg font-extrabold uppercase italic tracking-wide">{item.label}</span>
              {bookable && <span className="rounded-full bg-gold px-2.5 py-0.5 text-xs font-semibold text-navy-950">Book</span>}
            </span>
          );
          const tileClass = `group relative block h-full overflow-hidden rounded-2xl border border-navy-700 bg-navy-900`;

          return (
            <li
              key={item.slug}
              className={`h-64 shrink-0 snap-start sm:h-72 lg:h-[26rem] ${
                item.wide ? "w-[88%] sm:w-[30rem] lg:w-auto" : "w-[42%] sm:w-48 lg:w-auto"
              }`}
            >
              {bookable ? (
                <Link
                  href={`/book/${item.slug}`}
                  className={`${tileClass} transition-colors hover:border-gold/70`}
                  aria-label={`Book ${item.label}`}
                >
                  {media}
                  {caption}
                </Link>
              ) : (
                <div className={tileClass}>
                  {media}
                  {caption}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
