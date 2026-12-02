import type { Booking, BookingStatus, PaymentMethod, PaymentStatus } from "@/lib/types";

/** Treats a reserved booking whose hold ran out as expired. */
export function effectiveStatus(b: Pick<Booking, "booking_status" | "reserved_until">): BookingStatus {
  if (b.booking_status === "reserved" && b.reserved_until && new Date(b.reserved_until).getTime() <= Date.now()) {
    return "expired";
  }
  return b.booking_status;
}

/** Spots held by a slot's bookings that are still active. */
export function spotsTaken(bookings: Pick<Booking, "booking_status" | "reserved_until" | "players">[]): number {
  return bookings.reduce((sum, b) => {
    const st = effectiveStatus(b);
    return st === "reserved" || st === "pending_verification" || st === "confirmed" ? sum + (b.players ?? 1) : sum;
  }, 0);
}

const BOOKING: Record<BookingStatus, { label: string; cls: string }> = {
  reserved: { label: "Awaiting payment", cls: "border-sky-400/40 bg-sky-400/10 text-sky-200" },
  pending_verification: { label: "Verify payment", cls: "border-taken/50 bg-taken/10 text-taken" },
  confirmed: { label: "Confirmed", cls: "border-gold/50 bg-gold/10 text-gold" },
  cancelled: { label: "Cancelled", cls: "border-red-400/40 bg-red-500/10 text-red-200" },
  expired: { label: "Expired", cls: "border-navy-600 bg-navy-850 text-mist" },
};

const PAYMENT: Record<PaymentStatus, { label: string; cls: string }> = {
  pending: { label: "Not paid", cls: "border-navy-600 bg-navy-850 text-mist" },
  submitted: { label: "Customer says paid", cls: "border-taken/50 bg-taken/10 text-taken" },
  verified: { label: "Verified", cls: "border-gold/50 bg-gold/10 text-gold" },
  rejected: { label: "Rejected", cls: "border-red-400/40 bg-red-500/10 text-red-200" },
};

export function BookingBadge({ status }: { status: BookingStatus }) {
  const s = BOOKING[status];
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

export function PaymentBadge({ status, method }: { status: PaymentStatus; method?: PaymentMethod | null }) {
  const base = PAYMENT[status];
  const s =
    status === "verified" && method
      ? { ...base, label: method === "cash" ? "Paid in cash" : "Paid by UPI" }
      : base;
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}
