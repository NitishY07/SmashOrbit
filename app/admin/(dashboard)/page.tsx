import Link from "next/link";
import { BookingBadge } from "@/components/admin/status-badge";
import { EmptyState, ErrorBanner } from "@/components/ui";
import { formatDate, formatINR, formatSlot } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Booking, DashboardStats } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const supabase = await createClient();
  const [statsRes, pendingRes] = await Promise.all([
    supabase.rpc("admin_dashboard_stats"),
    supabase
      .from("bookings")
      .select("*, sports(name)")
      .eq("booking_status", "pending_verification")
      .order("payment_submitted_at", { ascending: true })
      .limit(6),
  ]);

  const stats = statsRes.data as DashboardStats | null;
  const pending = (pendingRes.data ?? []) as Booking[];

  const tiles = stats
    ? [
        { label: "Total bookings", value: String(stats.total_bookings), hint: "Excludes expired holds" },
        { label: "Confirmed", value: String(stats.confirmed_bookings) },
        { label: "Payments to verify", value: String(stats.pending_payments), highlight: stats.pending_payments > 0 },
        { label: "Open slots ahead", value: String(stats.available_slots), hint: "With room to book" },
        {
          label: "Revenue",
          value: formatINR(stats.total_revenue),
          hint: `UPI ${formatINR(stats.revenue_upi)}, cash ${formatINR(stats.revenue_cash)}`,
        },
      ]
    : [];

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Overview</h1>

      {statsRes.error ? (
        <div className="mt-6">
          <ErrorBanner message="We couldn't load the statistics. Refresh the page to try again." />
        </div>
      ) : (
        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <div
              key={t.label}
              className={`rounded-2xl border p-5 ${t.highlight ? "border-taken/50 bg-taken/[0.07]" : "border-navy-700 bg-navy-900"} ${
                t.label === "Revenue" ? "col-span-2 lg:col-span-1" : ""
              }`}
            >
              <dt className="text-sm text-mist">{t.label}</dt>
              <dd className={`mt-1 font-display text-4xl font-bold ${t.highlight ? "text-taken" : ""}`}>{t.value}</dd>
              {t.hint && <p className="mt-1 text-xs text-mist">{t.hint}</p>}
            </div>
          ))}
        </dl>
      )}

      <section className="mt-10">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Payments waiting for you</h2>
          <Link href="/admin/bookings?status=pending_verification" className="text-sm font-semibold text-gold hover:underline">
            Open bookings
          </Link>
        </div>
        <div className="mt-4">
          {pending.length === 0 ? (
            <EmptyState title="Nothing to verify">
              When a customer taps &ldquo;I have completed payment&rdquo;, the booking shows up here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-navy-800 overflow-hidden rounded-2xl border border-navy-700 bg-navy-900">
              {pending.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="font-semibold">
                      {b.booking_reference} <span className="font-normal text-mist">for {b.customer_name}</span>
                    </p>
                    <p className="text-sm text-mist">
                      {b.sports?.name}, {formatDate(b.slot_date)}, {formatSlot(b.start_time, b.end_time)}
                      {!b.exclusive && `, ${b.players} player${b.players === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-2xl font-bold">{formatINR(b.amount)}</span>
                    <BookingBadge status={b.booking_status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
