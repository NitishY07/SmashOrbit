"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CalendarX2, Clock, Minus, Plus } from "lucide-react";
import { Calendar } from "@/components/booking/calendar";
import { SlotPicker } from "@/components/booking/slot-picker";
import { StepIndicator } from "@/components/booking/step-indicator";
import { CourtArt } from "@/components/court-art";
import { EmptyState, ErrorBanner, FieldError, LoadingBlock, Spinner } from "@/components/ui";
import { MAX_PLAYERS_PER_BOOKING, RESERVATION_MINUTES } from "@/lib/config";
import { errorCode, friendlyError } from "@/lib/errors";
import { formatDate, formatINR, formatSlot, plural, toISODate, todayISO } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import type { AvailableDate, PublicSlot, Sport } from "@/lib/types";
import { normalizeMobile, normalizeName, validateMobile, validateName } from "@/lib/validation";

const REFRESH_MS = 20_000;
const MONTHS_AHEAD = 3;

function scrollToEl(el: HTMLElement | null) {
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Wait a frame so the newly revealed section has its height.
  requestAnimationFrame(() => el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
}

export function BookingFlow({ sport }: { sport: Pick<Sport, "id" | "name" | "slug"> }) {
  const router = useRouter();
  const today = useMemo(() => todayISO(), []);
  const [ty, tm] = today.split("-").map(Number);
  const minMonth = { year: ty, month: tm - 1 };
  const maxMonth = (() => {
    const d = new Date(Date.UTC(ty, tm - 1 + MONTHS_AHEAD, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  })();

  const [view, setView] = useState(minMonth);
  const [dates, setDates] = useState<Record<string, AvailableDate>>({});
  const [datesLoading, setDatesLoading] = useState(true);
  const [datesError, setDatesError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);

  const [players, setPlayers] = useState(1);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [touched, setTouched] = useState({ name: false, mobile: false });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const slotsRef = useRef<HTMLElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const selectedSlotRef = useRef<PublicSlot | null>(null);
  selectedSlotRef.current = selectedSlot;

  // ---- data loading ----------------------------------------------------

  const loadDates = useCallback(
    async (year: number, month: number, silent = false) => {
      const supabase = getBrowserClient();
      if (!silent) setDatesLoading(true);
      setDatesError(null);
      const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const { data, error } = await supabase.rpc("get_available_dates", {
        p_sport_id: sport.id,
        p_from: toISODate(year, month, 1),
        p_to: toISODate(year, month, lastDay),
      });
      if (error) {
        setDatesError(friendlyError(error, "We couldn't load the calendar."));
      } else {
        const map: Record<string, AvailableDate> = {};
        for (const d of (data ?? []) as AvailableDate[]) map[d.slot_date] = d;
        setDates(map);
      }
      setDatesLoading(false);
    },
    [sport.id],
  );

  const loadSlots = useCallback(
    async (date: string, silent = false) => {
      const supabase = getBrowserClient();
      if (!silent) {
        setSlotsLoading(true);
        setSlots([]);
      }
      setSlotsError(null);
      const { data, error } = await supabase.rpc("get_slots", { p_sport_id: sport.id, p_date: date });
      if (error) {
        if (!silent) setSlotsError(friendlyError(error, "We couldn't load the time slots."));
      } else {
        const list = ((data ?? []) as PublicSlot[]).map((s) => ({ ...s, price: Number(s.price) }));
        setSlots(list);
        const current = selectedSlotRef.current;
        if (current) {
          const fresh = list.find((s) => s.id === current.id);
          if (!fresh || fresh.availability !== "available") {
            setSelectedSlot(null);
            setSlotNotice("The time you picked was just taken or closed. Choose another time.");
          } else if (
            fresh.price !== current.price ||
            fresh.spots_left !== current.spots_left ||
            fresh.capacity !== current.capacity
          ) {
            setSelectedSlot(fresh);
            setPlayers((p) => Math.min(p, maxPlayersFor(fresh)));
          }
        }
      }
      setSlotsLoading(false);
    },
    [sport.id],
  );

  useEffect(() => {
    loadDates(view.year, view.month);
  }, [view.year, view.month, loadDates]);

  // Keep availability fresh while the page is open.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      loadDates(view.year, view.month, true);
      if (selectedDate) loadSlots(selectedDate, true);
    };
    const id = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [view.year, view.month, selectedDate, loadDates, loadSlots]);

  // ---- handlers --------------------------------------------------------

  function handleSelectDate(iso: string) {
    setSelectedDate(iso);
    setSelectedSlot(null);
    setSlotNotice(null);
    setSubmitError(null);
    loadSlots(iso);
    scrollToEl(slotsRef.current);
  }

  function handleSelectSlot(slot: PublicSlot) {
    setSelectedSlot(slot);
    setPlayers((p) => Math.max(1, Math.min(p, maxPlayersFor(slot))));
    setSlotNotice(null);
    setSubmitError(null);
    scrollToEl(detailsRef.current);
  }

  const nameError = validateName(name);
  const mobileError = validateMobile(mobile);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ name: true, mobile: true });
    if (nameError || mobileError || !selectedSlot || !selectedDate) return;

    setSubmitting(true);
    setSubmitError(null);
    const supabase = getBrowserClient();
    const { data, error } = await supabase.rpc("reserve_slot", {
      p_slot_id: selectedSlot.id,
      p_customer_name: normalizeName(name),
      p_mobile_number: normalizeMobile(mobile),
      p_players: selectedSlot.booking_type === "per_player" ? players : 1,
    });

    if (error || !data || (Array.isArray(data) && data.length === 0)) {
      setSubmitting(false);
      setSubmitError(friendlyError(error, "We couldn't reserve this slot. Try again."));
      const code = errorCode(error);
      if (code === "NOT_ENOUGH_SPOTS") {
        loadSlots(selectedDate, true);
        return;
      }
      if (
        code === "SLOT_TAKEN" ||
        code === "SLOT_FULL" ||
        code === "SLOT_CLOSED" ||
        code === "SLOT_NOT_FOUND" ||
        code === "SLOT_IN_PAST"
      ) {
        setSelectedSlot(null);
        loadSlots(selectedDate, true);
        loadDates(view.year, view.month, true);
        scrollToEl(slotsRef.current);
      }
      return;
    }

    const row = (Array.isArray(data) ? data[0] : data) as { booking_reference: string; access_token: string };
    router.push(`/booking/${encodeURIComponent(row.booking_reference)}?t=${encodeURIComponent(row.access_token)}`);
  }

  const step = selectedSlot ? 3 : selectedDate ? 2 : 1;
  const isGroup = selectedSlot?.booking_type === "per_player";
  const total = selectedSlot ? selectedSlot.price * (isGroup ? players : 1) : 0;
  const maxPlayers = selectedSlot ? maxPlayersFor(selectedSlot) : 1;

  // ---- render ----------------------------------------------------------

  return (
    <main className="mx-auto w-full max-w-3xl px-5 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg text-sm text-mist hover:text-chalk">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All sports
      </Link>

      <div className="mt-4 flex items-end justify-between gap-6">
        <h1 className="font-display text-3xl font-extrabold uppercase leading-none tracking-wide sm:text-5xl">{sport.name}</h1>
        <CourtArt slug={sport.slug} className="hidden h-14 w-24 shrink-0 text-gold/70 sm:block" />
      </div>
      <div className="mt-6 overflow-x-auto pb-1">
        <StepIndicator current={step} />
      </div>

      {/* Step 1: date */}
      <section className="panel mt-6 p-5 sm:p-7" aria-labelledby="date-heading">
        <h2 id="date-heading" className="mb-5 text-lg font-semibold">
          Pick a date
        </h2>
        {datesError ? (
          <ErrorBanner message={datesError} onRetry={() => loadDates(view.year, view.month)} />
        ) : (
          <Calendar
            year={view.year}
            month={view.month}
            today={today}
            minMonth={minMonth}
            maxMonth={maxMonth}
            dates={dates}
            loading={datesLoading}
            selected={selectedDate}
            onSelect={handleSelectDate}
            onMonthChange={(year, month) => setView({ year, month })}
          />
        )}
      </section>

      {/* Step 2: time */}
      <section
        ref={slotsRef}
        className={`panel mt-5 scroll-mt-4 p-5 sm:p-7 ${selectedDate ? "step-in" : "opacity-50"}`}
        aria-labelledby="time-heading"
      >
        <h2 id="time-heading" className="text-lg font-semibold">
          Pick a time
        </h2>
        {!selectedDate ? (
          <p className="mt-2 text-sm text-mist">Choose a date first to see the times.</p>
        ) : (
          <div className="mt-1">
            <p className="mb-5 text-sm text-mist">{formatDate(selectedDate, "long")}</p>
            {slotNotice && (
              <div className="mb-4">
                <ErrorBanner message={slotNotice} />
              </div>
            )}
            {slotsLoading ? (
              <LoadingBlock label="Loading times…" />
            ) : slotsError ? (
              <ErrorBanner message={slotsError} onRetry={() => loadSlots(selectedDate)} />
            ) : slots.length === 0 ? (
              <EmptyState icon={<CalendarX2 className="h-6 w-6" />} title="No times left on this date">
                Pick another date marked in green.
              </EmptyState>
            ) : (
              <SlotPicker slots={slots} selectedId={selectedSlot?.id ?? null} onSelect={handleSelectSlot} />
            )}
          </div>
        )}
      </section>

      {/* Step 3: details */}
      <section
        ref={detailsRef}
        className={`panel mt-5 scroll-mt-4 p-5 sm:p-7 ${selectedSlot ? "step-in" : "opacity-50"}`}
        aria-labelledby="details-heading"
      >
        <h2 id="details-heading" className="text-lg font-semibold">
          Your details
        </h2>
        {!selectedSlot || !selectedDate ? (
          <p className="mt-2 text-sm text-mist">Choose a time first.</p>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 grid gap-6 md:grid-cols-[1fr_17rem]">
            <div className="space-y-5">
              <div>
                <label htmlFor="name" className="label">
                  Full name
                </label>
                <input
                  id="name"
                  className="input"
                  autoComplete="name"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  aria-invalid={touched.name && !!nameError}
                  aria-describedby={touched.name && nameError ? "name-error" : undefined}
                  placeholder="As you'd like it on the booking"
                />
                <FieldError id="name-error" message={touched.name ? nameError : null} />
              </div>
              <div>
                <label htmlFor="mobile" className="label">
                  Mobile number
                </label>
                <div className="flex">
                  <span className="flex items-center rounded-l-xl border border-r-0 border-navy-600 bg-navy-850 px-3 text-mist">
                    +91
                  </span>
                  <input
                    id="mobile"
                    className="input rounded-l-none"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={mobile}
                    maxLength={14}
                    onChange={(e) => setMobile(e.target.value.replace(/[^\d\s+]/g, ""))}
                    onBlur={() => setTouched((t) => ({ ...t, mobile: true }))}
                    aria-invalid={touched.mobile && !!mobileError}
                    aria-describedby={touched.mobile && mobileError ? "mobile-error" : "mobile-hint"}
                    placeholder="98765 43210"
                  />
                </div>
                {touched.mobile && mobileError ? (
                  <FieldError id="mobile-error" message={mobileError} />
                ) : (
                  <p id="mobile-hint" className="mt-1.5 text-sm text-mist">
                    We use this only to contact you about this booking.
                  </p>
                )}
              </div>

              {isGroup && (
                <div>
                  <p id="players-label" className="label">
                    Number of players
                  </p>
                  <div className="flex items-center gap-3" role="group" aria-labelledby="players-label">
                    <button
                      type="button"
                      className="btn btn-secondary h-11 w-11 p-0"
                      onClick={() => setPlayers((p) => Math.max(1, p - 1))}
                      disabled={players <= 1}
                      aria-label="One player fewer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <output className="w-10 text-center font-display text-2xl font-extrabold" aria-live="polite">
                      {players}
                    </output>
                    <button
                      type="button"
                      className="btn btn-secondary h-11 w-11 p-0"
                      onClick={() => setPlayers((p) => Math.min(maxPlayers, p + 1))}
                      disabled={players >= maxPlayers}
                      aria-label="One more player"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-1.5 text-sm text-mist">
                    Paying for friends too? Add them here. {plural(selectedSlot.spots_left, "spot")} left in this game.
                  </p>
                </div>
              )}

              {submitError && <ErrorBanner message={submitError} />}

              <button type="submit" disabled={submitting} className="btn btn-primary w-full py-3.5 text-base">
                {submitting ? (
                  <>
                    <Spinner /> Reserving your slot…
                  </>
                ) : (
                  `Reserve and pay ${formatINR(total)}`
                )}
              </button>
              <p className="flex items-start gap-2 text-sm text-mist">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                We&rsquo;ll hold {isGroup ? (players > 1 ? "your spots" : "your spot") : "this slot"} for {RESERVATION_MINUTES}{" "}
                minutes while you pay by UPI.
              </p>
            </div>

            <aside className="h-fit rounded-xl border border-navy-700 bg-navy-850 p-5" aria-label="Booking summary">
              <p className="text-sm font-semibold">Booking summary</p>
              <dl className="mt-4 space-y-3 text-sm">
                <SummaryRow label="Sport" value={sport.name} />
                <SummaryRow label="Date" value={formatDate(selectedDate)} />
                <SummaryRow label="Time" value={formatSlot(selectedSlot.start_time, selectedSlot.end_time)} />
                {isGroup && (
                  <SummaryRow label="Players" value={`${players} × ${formatINR(selectedSlot.price)}`} />
                )}
                <SummaryRow label="Name" value={normalizeName(name) || "—"} />
                <SummaryRow label="Mobile" value={mobile ? `+91 ${normalizeMobile(mobile)}` : "—"} />
              </dl>
              <div className="mt-4 flex items-baseline justify-between border-t border-navy-700 pt-4">
                <span className="text-sm text-mist">Amount</span>
                <span className="font-display text-3xl font-bold text-gold">{formatINR(total)}</span>
              </div>
            </aside>
          </form>
        )}
      </section>
    </main>
  );
}

function maxPlayersFor(slot: PublicSlot) {
  return slot.booking_type === "per_player" ? Math.max(1, Math.min(MAX_PLAYERS_PER_BOOKING, slot.spots_left)) : 1;
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-mist">{label}</dt>
      <dd className="break-words text-right font-medium">{value}</dd>
    </div>
  );
}
