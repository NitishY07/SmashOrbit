import Image from "next/image";
import Link from "next/link";
import { CalendarCheck2, QrCode, ShieldCheck } from "lucide-react";
import { CourtArt } from "@/components/court-art";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { VenueGallery } from "@/components/venue-gallery";
import { ErrorBanner, EmptyState } from "@/components/ui";
import { SITE_NAME, TAGLINE, VENUE_AREA } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import poster from "@/public/brand/smash-orbit-poster.jpg";
import type { Sport } from "@/lib/types";

// Always read fresh data so admin changes show up immediately.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sports")
    .select("*")
    .eq("is_active", true)
    .order("sort_order");
  const sports = (data ?? []) as Sport[];

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 sm:px-8">
        {/* Phones: poster, venue, then the heading. Desktop: poster beside the heading, venue below. */}
        <section className="grid gap-10 pb-12 pt-2 sm:pb-16 lg:grid-cols-[minmax(0,28rem)_1fr] lg:items-center lg:gap-x-14">
          <div className="order-1 overflow-hidden rounded-3xl border border-navy-700 shadow-[0_30px_80px_-30px_rgba(27,58,143,0.9)]">
            <Image
              src={poster}
              alt={`${SITE_NAME}. ${TAGLINE} Sports events, community meetups, treks and more in ${VENUE_AREA}.`}
              priority
              placeholder="blur"
              sizes="(min-width: 1024px) 448px, 100vw"
              className="h-auto w-full"
            />
          </div>

          <div className="order-3 lg:order-2">
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
              Book Your Game.
              <br />
              Play Your Way.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-mist">
              Pick a sport, choose a free time and pay by UPI. We confirm your booking as soon as we check the payment.
            </p>
            <a href="#sports" className="btn btn-primary mt-8 px-7 py-3.5 text-base">
              Choose a sport
            </a>
          </div>

          <div className="order-2 min-w-0 lg:order-3 lg:col-span-2">
            <VenueGallery activeSlugs={sports.map((s) => s.slug)} />
          </div>
        </section>

        <section id="sports" aria-labelledby="sports-heading" className="scroll-mt-6">
          <h2 id="sports-heading" className="sr-only">
            Choose a sport
          </h2>

          {error ? (
            <ErrorBanner message="We couldn't load the sports right now. Refresh the page to try again." />
          ) : sports.length === 0 ? (
            <EmptyState title="No sports are open for booking right now">Check back soon.</EmptyState>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {sports.map((sport, i) => (
                <li key={sport.id}>
                  <Link
                    href={`/book/${sport.slug}`}
                    className="group flex h-full flex-col overflow-hidden rounded-3xl border border-navy-700 bg-navy-900/80 backdrop-blur transition-colors hover:border-gold/60"
                  >
                    {/* The drawing is positioned absolutely so it can never change the card's
                        size (iPhone Safari otherwise grows the card to a huge height). */}
                    <div className="ratio-16-10 relative overflow-hidden bg-[radial-gradient(ellipse_at_30%_20%,#1B3A8F_0%,#0C1A3A_70%)] text-gold/85 transition-colors group-hover:text-gold">
                      {sport.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={sport.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <CourtArt
                          slug={sport.slug}
                          animate
                          delayMs={150 + i * 140}
                          className="absolute inset-0 px-8 py-7"
                        />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col gap-4 p-6">
                      <div>
                        <h3 className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide">{sport.name}</h3>
                        {sport.description && <p className="mt-2 text-sm text-mist">{sport.description}</p>}
                      </div>
                      <span className="btn btn-primary mt-auto w-full group-hover:bg-gold-dim">Book now</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-14 grid gap-6 border-t border-navy-800 pt-10 text-sm sm:grid-cols-3">
          <div className="flex gap-3">
            <CalendarCheck2 className="h-5 w-5 shrink-0 text-gold" aria-hidden />
            <p className="text-mist">
              <span className="font-semibold text-chalk">Live availability.</span> You only see times that are free to
              book.
            </p>
          </div>
          <div className="flex gap-3">
            <QrCode className="h-5 w-5 shrink-0 text-gold" aria-hidden />
            <p className="text-mist">
              <span className="font-semibold text-chalk">Pay by any UPI app.</span> Google Pay, PhonePe, Paytm or your
              bank app.
            </p>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-gold" aria-hidden />
            <p className="text-mist">
              <span className="font-semibold text-chalk">Your slot is held while you pay.</span> Nobody else can take
              it for 10 minutes.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
