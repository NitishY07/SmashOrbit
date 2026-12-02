import { BookingsManager } from "@/components/admin/bookings-manager";

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Bookings</h1>
      <BookingsManager initialStatus={status ?? "all"} />
    </div>
  );
}
