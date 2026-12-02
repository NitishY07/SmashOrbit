import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingFlow } from "@/components/booking/booking-flow";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";
import type { Sport } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

async function getSport(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("sports")
    .select("id, name, slug, is_active")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  return data as Pick<Sport, "id" | "name" | "slug" | "is_active"> | null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const sport = await getSport(slug);
  return { title: sport ? `Book ${sport.name}` : "Book a slot" };
}

export default async function BookSportPage({ params }: Params) {
  const { slug } = await params;
  const sport = await getSport(slug);
  if (!sport) notFound();

  return (
    <div className="min-h-dvh pb-16">
      <SiteHeader />
      <BookingFlow sport={{ id: sport.id, name: sport.name, slug: sport.slug }} />
    </div>
  );
}
