"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Check, Hourglass, Smartphone, TimerOff, XCircle } from "lucide-react";
import { ErrorBanner, LoadingBlock, Spinner } from "@/components/ui";
import { SITE_NAME } from "@/lib/config";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatINR, formatMobile, formatSlot } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import type { PublicBooking } from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function BookingStatusView({ reference, token }: { reference: string; token: string }) {
  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  const load = useCallback(
    async (silent = false) => {
      if (!UUID_RE.test(token)) {
        setError("This booking link is incomplete. Open the full link you got after reserving.");
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      const supabase = getBrowserClient();
      const { data, error } = await supabase.rpc("get_booking", { p_reference: reference, p_token: token });
      if (error) {
        if (!silent) setError(friendlyError(error, "We couldn't load this booking."));
      } else {
        const b = data as PublicBooking;
        b.amount = Number(b.amount);
        setBooking(b);
        setClockOffset(new Date(b.server_now).getTime() - Date.now());
        setError(null);
      }
      setLoading(false);
    },
    [reference, token],
  );

  useEffect(() => {
    load();
  }, [load]);

  // While waiting for the admin, check for updates.
  useEffect(() => {
    if (booking?.booking_status !== "pending_verification") return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [booking?.booking_status, load]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-5 sm:px-8">
        <LoadingBlock label="Loading your booking…" />
      </main>
    );
  }

  if (error || !booking) {
    return (
      <main className="mx-auto max-w-xl px-5 sm:px-8">
        <ErrorBanner message={error ?? "We couldn't load this booking."} onRetry={() => load()} />
        <Link href="/" className="btn btn-secondary mt-6">
          Back to the home page
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-5 sm:px-8">
      {booking.booking_status === "reserved" && (
        <PaymentScreen
          booking={booking}
          token={token}
          clockOffset={clockOffset}
          onSubmitted={() => load(true)}
          onExpired={() => load(true)}
        />
      )}
      {booking.booking_status === "pending_verification" && <PendingScreen booking={booking} />}
      {booking.booking_status === "confirmed" && <ConfirmedScreen booking={booking} />}
      {booking.booking_status === "expired" && <ExpiredScreen booking={booking} />}
      {booking.booking_status === "cancelled" && <CancelledScreen booking={booking} />}
    </main>
  );
}

// ---------------------------------------------------------------------------

function PaymentScreen({
  booking,
  token,
  clockOffset,
  onSubmitted,
  onExpired,
}: {
  booking: PublicBooking;
  token: string;
  clockOffset: number;
  onSubmitted: () => void;
  onExpired: () => void;
}) {
  const [remaining, setRemaining] = useState(() => msLeft(booking.reserved_until, clockOffset));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { upi_id, payee_name, qr_code_url, payment_instructions } = booking.payment;

  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  useEffect(() => {
    const id = window.setInterval(() => {
      const left = msLeft(booking.reserved_until, clockOffset);
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(id);
        onExpiredRef.current();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [booking.reserved_until, clockOffset]);

  async function confirmPaid() {
    setSubmitting(true);
    setSubmitError(null);
    const supabase = getBrowserClient();
    const { error } = await supabase.rpc("submit_payment", {
      p_reference: booking.booking_reference,
      p_token: token,
    });
    if (error) {
      setSubmitError(friendlyError(error));
      setSubmitting(false);
      onSubmitted(); // refresh: the booking may have expired meanwhile
      return;
    }
    onSubmitted();
  }

  const upiLink = upi_id
    ? `upi://pay?pa=${encodeURIComponent(upi_id)}&pn=${encodeURIComponent(payee_name || SITE_NAME)}&am=${booking.amount.toFixed(
        2,
      )}&cu=INR&tn=${encodeURIComponent(`Booking ${booking.booking_reference}`)}`
    : null;
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  const urgent = remaining < 120_000;
  const hasPaymentDetails = !!(qr_code_url || upi_id);

  return (
    <div className="step-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-mist">Booking {booking.booking_reference}</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold leading-none sm:text-4xl">Pay to confirm</h1>
        </div>
        <div
          className={`rounded-xl border px-4 py-2 text-sm ${
            urgent ? "border-taken/50 bg-taken/10 text-taken" : "border-navy-600 bg-navy-850 text-mist"
          }`}
          role="timer"
          aria-live={urgent ? "polite" : "off"}
        >
          Slot held for{" "}
          <span className="font-display text-xl font-bold tabular-nums text-chalk">
            {mins}:{String(secs).padStart(2, "0")}
          </span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="panel flex min-w-0 flex-col items-center p-5 text-center sm:p-6" aria-label="UPI QR code">
          {qr_code_url ? (
            <div className="w-full max-w-[16.5rem] rounded-2xl bg-white p-3 sm:max-w-[17.5rem]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qr_code_url}
                alt={`UPI QR code to pay ${formatINR(booking.amount)}`}
                className="block aspect-square h-auto w-full object-contain"
              />
            </div>
          ) : (
            <p className="py-10 text-sm text-mist">The QR code isn&rsquo;t available. Pay using the UPI ID instead.</p>
          )}
          <p className="mt-5 text-sm text-mist">Amount to pay</p>
          <p className="font-display text-4xl font-extrabold text-gold sm:text-5xl">{formatINR(booking.amount)}</p>
          {upi_id && <CopyRow label="UPI ID" value={upi_id} />}
          {upiLink && (
            <a href={upiLink} className="btn btn-secondary mt-4 w-full md:hidden">
              <Smartphone className="h-4 w-4" aria-hidden /> Open a UPI app on this phone
            </a>
          )}
        </section>

        <section className="panel flex min-w-0 flex-col p-5 sm:p-6" aria-label="Payment steps">
          {!hasPaymentDetails ? (
            <ErrorBanner message="Payment details haven't been set up yet. Contact the venue to complete this booking." />
          ) : (
            <>
              <p className="font-semibold">How to pay</p>
              <ol className="mt-3 space-y-2.5 text-sm text-mist">
                <li className="flex gap-3">
                  <span className="font-display text-lg font-bold leading-5 text-gold">1</span>
                  Open Google Pay, PhonePe, Paytm or your bank&rsquo;s UPI app and scan the QR code.
                </li>
                <li className="flex gap-3">
                  <span className="font-display text-lg font-bold leading-5 text-gold">2</span>
                  Pay exactly {formatINR(booking.amount)}. Add {booking.booking_reference} as the note if your app asks.
                </li>
                <li className="flex gap-3">
                  <span className="font-display text-lg font-bold leading-5 text-gold">3</span>
                  When the payment succeeds, come back here and tap the button below.
                </li>
              </ol>
              {payment_instructions && (
                <p className="mt-4 whitespace-pre-line rounded-xl bg-navy-850 px-4 py-3 text-sm text-mist">
                  {payment_instructions}
                </p>
              )}
            </>
          )}

          <BookingDetails booking={booking} className="mt-5" />

          {submitError && (
            <div className="mt-4">
              <ErrorBanner message={submitError} />
            </div>
          )}

          <button
            type="button"
            onClick={confirmPaid}
            disabled={submitting || remaining <= 0}
            className="btn btn-primary mt-5 w-full py-3.5 text-base"
          >
            {submitting ? (
              <>
                <Spinner /> Sending…
              </>
            ) : (
              "I have completed payment"
            )}
          </button>
          <p className="mt-2 text-xs text-mist">
            Tap only after the payment succeeds. We check every payment before confirming the booking.
          </p>
        </section>
      </div>
    </div>
  );
}

function PendingScreen({ booking }: { booking: PublicBooking }) {
  return (
    <StatusLayout
      icon={<Hourglass className="h-7 w-7 text-taken" aria-hidden />}
      title="Payment verification pending"
      booking={booking}
    >
      <p>
        Thanks, {firstName(booking.customer_name)}. We&rsquo;re checking your payment of {formatINR(booking.amount)}.{" "}
        {booking.per_player
          ? `Your ${booking.players === 1 ? "spot is" : `${booking.players} spots are`} held in the meantime.`
          : "Your slot is held for you in the meantime."}
      </p>
      <p className="mt-2">This page updates on its own once your booking is confirmed. You can also bookmark it and come back later.</p>
    </StatusLayout>
  );
}

function ConfirmedScreen({ booking }: { booking: PublicBooking }) {
  return (
    <StatusLayout
      icon={<CheckCircle2 className="h-7 w-7 text-gold" aria-hidden />}
      title="Booking confirmed"
      booking={booking}
      tone="success"
    >
      <p>
        {booking.per_player
          ? `You're in the game${booking.players > 1 ? ` with ${booking.players - 1} friend${booking.players === 2 ? "" : "s"}` : ""}.`
          : "Your payment is verified and the slot is yours."}{" "}
        Show the booking ID at the venue. Taking a screenshot of this page is a good idea.
      </p>
    </StatusLayout>
  );
}

function ExpiredScreen({ booking }: { booking: PublicBooking }) {
  return (
    <StatusLayout
      icon={<TimerOff className="h-7 w-7 text-mist" aria-hidden />}
      title="Reservation expired"
      booking={booking}
      action={
        <Link href={`/book/${booking.sport_slug}`} className="btn btn-primary">
          Pick a new time
        </Link>
      }
    >
      <p>The hold on this slot ran out before the payment was confirmed, so the slot has been released.</p>
      <p className="mt-2">
        Already paid? Contact the venue with booking ID {booking.booking_reference} and we&rsquo;ll sort it out.
      </p>
    </StatusLayout>
  );
}

function CancelledScreen({ booking }: { booking: PublicBooking }) {
  const rejected = booking.payment_status === "rejected";
  return (
    <StatusLayout
      icon={<XCircle className="h-7 w-7 text-red-300" aria-hidden />}
      title={rejected ? "Payment couldn't be verified" : "Booking cancelled"}
      booking={booking}
      action={
        <Link href={`/book/${booking.sport_slug}`} className="btn btn-primary">
          Book another time
        </Link>
      }
    >
      <p>
        {rejected
          ? "We couldn't find a matching payment, so this booking was not confirmed and the slot has been released."
          : "This booking has been cancelled and the slot released."}
      </p>
      {booking.admin_note && <p className="mt-2">Note from the venue: {booking.admin_note}</p>}
      <p className="mt-2">If money left your account, contact the venue with booking ID {booking.booking_reference}.</p>
    </StatusLayout>
  );
}

// ---------------------------------------------------------------------------

function StatusLayout({
  icon,
  title,
  booking,
  children,
  action,
  tone,
}: {
  icon: React.ReactNode;
  title: string;
  booking: PublicBooking;
  children: React.ReactNode;
  action?: React.ReactNode;
  tone?: "success";
}) {
  return (
    <div className="step-in mx-auto max-w-xl">
      <div className="flex items-center gap-3">
        {icon}
        <h1 className="font-display text-2xl font-extrabold leading-tight sm:text-4xl">{title}</h1>
      </div>
      <div className="mt-4 text-mist">{children}</div>

      <section
        className={`mt-8 overflow-hidden rounded-2xl border ${
          tone === "success" ? "border-gold/50" : "border-navy-700"
        } bg-navy-900`}
        aria-label="Booking details"
      >
        <div className={`px-6 py-5 ${tone === "success" ? "bg-gold text-navy-950" : "bg-navy-850"}`}>
          <p className={`text-sm ${tone === "success" ? "text-navy-800" : "text-mist"}`}>Booking ID</p>
          <p className="font-display text-3xl font-extrabold tracking-wider">{booking.booking_reference}</p>
        </div>
        <BookingDetails booking={booking} className="px-6 py-5" bare />
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        {action}
        <Link href="/" className="btn btn-secondary">
          Home
        </Link>
      </div>
    </div>
  );
}

function BookingDetails({
  booking,
  className = "",
  bare = false,
}: {
  booking: PublicBooking;
  className?: string;
  bare?: boolean;
}) {
  const rows: [string, string][] = [
    ["Sport", booking.sport_name],
    ["Date", formatDate(booking.slot_date)],
    ["Time", formatSlot(booking.start_time, booking.end_time)],
    ["Name", booking.customer_name],
    ["Mobile", formatMobile(booking.mobile_number)],
  ];
  if (booking.per_player) rows.push(["Players", String(booking.players)]);
  rows.push(["Amount", formatINR(booking.amount)]);
  if (booking.payment_status === "verified" && booking.payment_method) {
    rows.push(["Paid by", booking.payment_method === "cash" ? "Cash" : "UPI"]);
  }
  return (
    <dl className={`${bare ? "" : "rounded-xl border border-navy-700 p-4"} space-y-2.5 text-sm ${className}`}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4">
          <dt className="text-mist">{k}</dt>
          <dd className="text-right font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the value is still visible to copy by hand */
    }
  }
  return (
    <div className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-navy-700 bg-navy-850 px-4 py-2.5 text-left">
      <div className="min-w-0">
        <p className="text-xs text-mist">{label}</p>
        <p className="break-all font-medium">{value}</p>
      </div>
      <button type="button" onClick={copy} className="btn btn-secondary btn-sm shrink-0" aria-label={`Copy ${label}`}>
        {copied ? <Check className="h-4 w-4 text-gold" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function msLeft(until: string | null, offset: number) {
  if (!until) return 0;
  return Math.max(0, new Date(until).getTime() - (Date.now() + offset));
}

function firstName(name: string) {
  return name.split(" ")[0];
}
