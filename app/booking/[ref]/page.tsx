import type { Metadata } from "next";
import { BookingStatusView } from "@/components/booking/booking-status";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ t?: string }>;
};

export default async function BookingPage({ params, searchParams }: Props) {
  const { ref } = await params;
  const { t } = await searchParams;

  return (
    <div className="min-h-dvh pb-16">
      <SiteHeader />
      <BookingStatusView reference={decodeURIComponent(ref)} token={t ?? ""} />
    </div>
  );
}
