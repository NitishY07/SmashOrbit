"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Lock, Pencil, Trash2, Unlock, UserPlus, Users } from "lucide-react";
import { AddBookingDialog, type SlotOption } from "@/components/admin/add-booking-dialog";
import { Dialog } from "@/components/admin/dialog";
import { BookingBadge, PaymentBadge, effectiveStatus, spotsTaken } from "@/components/admin/status-badge";
import { EmptyState, ErrorBanner, LoadingBlock, Spinner } from "@/components/ui";
import { friendlyError } from "@/lib/errors";
import {
  addDaysISO,
  formatDate,
  formatINR,
  formatMobile,
  formatSlot,
  formatTime,
  normalizeEndTime,
  plural,
  toInputTime,
  todayISO,
} from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Booking, BookingType, Slot, Sport } from "@/lib/types";

type SlotBooking = Pick<
  Booking,
  | "id"
  | "booking_reference"
  | "customer_name"
  | "mobile_number"
  | "booking_status"
  | "reserved_until"
  | "players"
  | "amount"
  | "payment_status"
  | "payment_method"
  | "source"
>;
type SlotRow = Slot & { bookings: SlotBooking[] };

const WEEKDAYS = [
  { n: 1, label: "Mon" },
  { n: 2, label: "Tue" },
  { n: 3, label: "Wed" },
  { n: 4, label: "Thu" },
  { n: 5, label: "Fri" },
  { n: 6, label: "Sat" },
  { n: 7, label: "Sun" },
];

const BOOKING_SELECT =
  "*, bookings(id, booking_reference, customer_name, mobile_number, booking_status, reserved_until, players, amount, payment_status, payment_method, source)";

function activeBookings(slot: SlotRow): SlotBooking[] {
  return slot.bookings.filter((b) => {
    const s = effectiveStatus(b);
    return s === "reserved" || s === "pending_verification" || s === "confirmed";
  });
}

/** Default player limit for a new group game, by sport. Change to suit your venue. */
function defaultCapacity(sportName: string) {
  return /football/i.test(sportName) ? 18 : 8;
}

function activeBooking(slot: SlotRow): SlotBooking | undefined {
  return slot.bookings.find((b) => {
    const s = effectiveStatus(b);
    return s === "reserved" || s === "pending_verification" || s === "confirmed";
  });
}

function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function SlotsManager({
  sports,
  defaultPrice,
}: {
  sports: Pick<Sport, "id" | "name" | "is_active">[];
  defaultPrice: number;
}) {
  const today = useMemo(() => todayISO(), []);
  const [sportId, setSportId] = useState(sports[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<SlotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SlotRow | null>(null);
  const [deleting, setDeleting] = useState<SlotRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [roster, setRoster] = useState<SlotRow | null>(null);
  const [addingTo, setAddingTo] = useState<SlotOption | null>(null);

  const sport = sports.find((s) => s.id === sportId);

  const load = useCallback(async () => {
    if (!sportId) return;
    setLoading(true);
    const supabase = getBrowserClient();
    const { data, error } = await supabase
      .from("slots")
      .select(BOOKING_SELECT)
      .eq("sport_id", sportId)
      .eq("date", date)
      .order("start_time");
    if (error) setError(friendlyError(error, "We couldn't load slots."));
    else {
      setError(null);
      const list = ((data ?? []) as SlotRow[]).map((s) => ({
        ...s,
        price: Number(s.price),
        bookings: s.bookings.map((b) => ({ ...b, amount: Number(b.amount) })),
      }));
      setSlots(list);
      // keep an open players list in sync
      setRoster((r) => (r ? (list.find((x) => x.id === r.id) ?? null) : null));
    }
    setLoading(false);
  }, [sportId, date]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  async function toggleStatus(slot: SlotRow) {
    setBusyId(slot.id);
    const next = slot.status === "open" ? "closed" : "open";
    const { error } = await getBrowserClient().from("slots").update({ status: next }).eq("id", slot.id);
    setBusyId(null);
    if (error) setToast({ kind: "err", text: friendlyError(error) });
    else setSlots((list) => list.map((s) => (s.id === slot.id ? { ...s, status: next } : s)));
  }

  async function setAll(status: "open" | "closed") {
    setBusyId("all");
    const { error } = await getBrowserClient()
      .from("slots")
      .update({ status })
      .eq("sport_id", sportId)
      .eq("date", date)
      .neq("status", status);
    setBusyId(null);
    if (error) setToast({ kind: "err", text: friendlyError(error) });
    else {
      setToast({ kind: "ok", text: status === "open" ? "All slots on this day are open." : "All slots on this day are closed." });
      load();
    }
  }

  const isPastDay = date < today;
  const openCount = slots.filter((s) => s.status === "open").length;

  if (sports.length === 0) {
    return (
      <div className="mt-6">
        <EmptyState title="No sports yet">Run the database setup in supabase/schema.sql to add the sports.</EmptyState>
      </div>
    );
  }

  return (
    <div className="mt-6">
      {/* Sport + date controls */}
      <div className="panel grid gap-4 p-4 sm:grid-cols-[minmax(0,14rem)_1fr] sm:p-5">
        <div>
          <label htmlFor="sport" className="label">
            Sport
          </label>
          <select id="sport" className="input" value={sportId} onChange={(e) => setSportId(e.target.value)}>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.is_active ? "" : " (disabled)"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="date" className="label">
            Date
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary px-3"
              onClick={() => setDate((d) => addDaysISO(d, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              id="date"
              type="date"
              className="input"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary px-3"
              onClick={() => setDate((d) => addDaysISO(d, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {date !== today && (
              <button type="button" className="btn btn-secondary hidden sm:inline-flex" onClick={() => setDate(today)}>
                Today
              </button>
            )}
          </div>
        </div>
      </div>

      {sport && !sport.is_active && (
        <p className="mt-4 rounded-xl border border-taken/40 bg-taken/10 px-4 py-3 text-sm text-taken">
          {sport.name} is disabled, so customers can&rsquo;t see these slots. Turn it on under Sports.
        </p>
      )}

      {toast && (
        <p
          role="status"
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            toast.kind === "ok" ? "border-gold/40 bg-gold/10 text-gold" : "border-red-400/30 bg-red-500/10 text-red-100"
          }`}
        >
          {toast.text}
        </p>
      )}

      {/* Day header */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{formatDate(date, "long")}</h2>
          {!loading && (
            <p className="text-sm text-mist">
              {slots.length} slot{slots.length === 1 ? "" : "s"}, {openCount} open
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {slots.length > 0 && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll("open")} disabled={busyId === "all"}>
                <Unlock className="h-3.5 w-3.5" aria-hidden /> Open all
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll("closed")} disabled={busyId === "all"}>
                <Lock className="h-3.5 w-3.5" aria-hidden /> Close all
              </button>
            </>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Add slots
          </button>
        </div>
      </div>

      {/* Slot list */}
      <div className="mt-4">
        {loading ? (
          <LoadingBlock label="Loading slots…" />
        ) : error ? (
          <ErrorBanner message={error} onRetry={load} />
        ) : slots.length === 0 ? (
          <EmptyState icon={<CalendarPlus className="h-6 w-6" />} title="No slots on this day">
            {isPastDay ? (
              "This date has passed."
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="font-semibold text-gold hover:underline">
                Add slots for this day
              </button>
            )}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-navy-800 overflow-hidden rounded-2xl border border-navy-700 bg-navy-900">
            {slots.map((slot) => {
              const booking = activeBooking(slot);
              const open = slot.status === "open";
              const group = slot.booking_type === "per_player";
              const taken = spotsTaken(slot.bookings);
              return (
                <li key={slot.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 sm:px-5">
                  <div className="min-w-[10.5rem]">
                    <p className="font-semibold">
                      {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                    </p>
                    <p className="text-sm text-mist">
                      {group ? `${formatINR(slot.price)} / player` : formatINR(slot.price)}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={open}
                    aria-label={`${formatTime(slot.start_time)} slot ${open ? "open" : "closed"}`}
                    onClick={() => toggleStatus(slot)}
                    disabled={busyId === slot.id}
                    className="flex items-center gap-2.5 text-sm"
                  >
                    <span
                      className={`relative block h-6 w-11 shrink-0 rounded-full transition-colors ${open ? "bg-gold" : "bg-navy-600"}`}
                      aria-hidden
                    >
                      <span
                        className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-chalk transition-transform ${
                          open ? "translate-x-[22px]" : "translate-x-0.5"
                        }`}
                      />
                    </span>
                    <span className={open ? "text-gold" : "text-mist"}>{open ? "Open" : "Closed"}</span>
                    {busyId === slot.id && <Spinner className="h-3.5 w-3.5" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    {group ? (
                      <button
                        type="button"
                        onClick={() => setRoster(slot)}
                        className="group flex w-full max-w-xs flex-col gap-1.5 rounded-lg text-left text-sm"
                        aria-label={`${taken} of ${slot.capacity} players booked. Show players`}
                      >
                        <span className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-gold" aria-hidden />
                          <span className="font-semibold">
                            {taken} / {slot.capacity} players
                          </span>
                          {taken >= slot.capacity && (
                            <span className="rounded-full border border-taken/50 px-2 text-xs text-taken">Full</span>
                          )}
                          <span className="text-xs text-gold group-hover:underline">Show players</span>
                        </span>
                        <span className="h-1.5 w-full overflow-hidden rounded-full bg-navy-700" aria-hidden>
                          <span
                            className={`block h-full rounded-full ${taken >= slot.capacity ? "bg-taken" : "bg-gold"}`}
                            style={{ width: `${Math.min(100, (taken / slot.capacity) * 100)}%` }}
                          />
                        </span>
                      </button>
                    ) : booking ? (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <BookingBadge status={effectiveStatus(booking)} />
                        <span className="truncate text-mist">
                          {booking.booking_reference}, {booking.customer_name}
                        </span>
                      </div>
                    ) : (
                      <span className="text-sm text-mist">{open ? "Free" : "Not bookable"}</span>
                    )}
                  </div>

                  <div className="flex gap-1.5">
                    {(group ? taken < slot.capacity : !booking) && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setAddingTo({ ...slot, taken, sportName: sport?.name })}
                        aria-label={`Add ${group ? "a player" : "a booking"} to the ${formatTime(slot.start_time)} slot`}
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden /> {group ? "Add player" : "Add booking"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEditing(slot)}
                      aria-label={`Edit ${formatTime(slot.start_time)} slot`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setDeleting(slot)}
                      disabled={taken > 0}
                      title={taken > 0 ? "This slot has active bookings" : undefined}
                      aria-label={`Delete ${formatTime(slot.start_time)} slot`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <RosterDialog
        slot={roster}
        sportName={sport?.name ?? ""}
        onClose={() => setRoster(null)}
        onAdd={(sl) => setAddingTo({ ...sl, taken: spotsTaken(sl.bookings), sportName: sport?.name })}
      />

      <AddBookingDialog
        open={!!addingTo}
        slot={addingTo}
        onClose={() => setAddingTo(null)}
        onDone={(msg) => {
          setAddingTo(null);
          setToast({ kind: "ok", text: msg });
          load();
        }}
      />

      <EditSlotDialog
        slot={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          setToast({ kind: "ok", text: "Slot updated." });
          load();
        }}
      />

      <DeleteSlotDialog
        slot={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null);
          setToast({ kind: "ok", text: "Slot deleted." });
          load();
        }}
      />

      <AddSlotsDialog
        open={adding}
        sportId={sportId}
        sportName={sport?.name ?? ""}
        date={date}
        today={today}
        defaultPrice={defaultPrice}
        onClose={() => setAdding(false)}
        onCreated={(msg) => {
          setAdding(false);
          setToast({ kind: "ok", text: msg });
          load();
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function EditSlotDialog({ slot, onClose, onSaved }: { slot: SlotRow | null; onClose: () => void; onSaved: () => void }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [price, setPrice] = useState("");
  const [type, setType] = useState<BookingType>("court");
  const [capacity, setCapacity] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = slot ? spotsTaken(slot.bookings) : 0;
  const booked = taken > 0;

  useEffect(() => {
    if (slot) {
      setStart(toInputTime(slot.start_time));
      setEnd(toInputTime(slot.end_time));
      setPrice(String(slot.price));
      setType(slot.booking_type);
      setCapacity(String(slot.booking_type === "per_player" ? slot.capacity : 18));
      setError(null);
      setBusy(false);
    }
  }, [slot]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    const p = Number(price);
    if (!start || !end) return setError("Enter a start and end time.");
    const endNorm = normalizeEndTime(end);
    if (toMinutes(endNorm) <= toMinutes(start)) return setError("The end time must be after the start time.");
    if (!Number.isFinite(p) || p < 0) return setError("Enter a price of 0 or more.");

    const cap = type === "per_player" ? Number(capacity) : 1;
    if (!Number.isInteger(cap) || cap < 1 || cap > 500) return setError("Set the maximum players between 1 and 500.");
    if (type === "per_player" && cap < taken) {
      return setError(`${taken} players are already booked. Set the maximum to at least ${taken}.`);
    }

    setBusy(true);
    setError(null);
    const changes: Partial<Slot> = { price: p, capacity: cap };
    if (!booked) {
      changes.start_time = start;
      changes.end_time = endNorm;
      changes.booking_type = type;
    }
    const { error } = await getBrowserClient().from("slots").update(changes).eq("id", slot.id);
    setBusy(false);
    if (error) setError(friendlyError(error));
    else onSaved();
  }

  return (
    <Dialog open={!!slot} onClose={onClose} title="Edit slot">
      {slot && (
        <form onSubmit={save} className="space-y-4">
          <p className="text-sm text-mist">{formatDate(slot.date, "long")}</p>
          {booked && (
            <p className="rounded-xl bg-navy-850 px-4 py-3 text-sm text-mist">
              This slot has active bookings, so its time and type can&rsquo;t change.
              {slot.booking_type === "per_player"
                ? " You can still change the price and the maximum players."
                : " You can still change the price."}{" "}
              Players already booked keep the price they paid.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-start" className="label">
                Starts
              </label>
              <input id="edit-start" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} disabled={booked} />
            </div>
            <div>
              <label htmlFor="edit-end" className="label">
                Ends
              </label>
              <input id="edit-end" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} disabled={booked} />
            </div>
          </div>
          <BookingTypeFields
            idPrefix="edit"
            type={type}
            onType={setType}
            capacity={capacity}
            onCapacity={setCapacity}
            lockType={booked}
            minCapacity={Math.max(1, taken)}
          />
          <div>
            <label htmlFor="edit-price" className="label">
              {type === "per_player" ? "Price per player (₹)" : "Price (₹)"}
            </label>
            <input
              id="edit-price"
              type="number"
              min={0}
              step="1"
              inputMode="decimal"
              className="input"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          {error && <ErrorBanner message={error} />}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <Spinner />} Save slot
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function DeleteSlotDialog({ slot, onClose, onDeleted }: { slot: SlotRow | null; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBusy(false);
    setError(null);
  }, [slot]);

  async function remove() {
    if (!slot) return;
    setBusy(true);
    const { error } = await getBrowserClient().from("slots").delete().eq("id", slot.id);
    setBusy(false);
    if (error) setError(friendlyError(error));
    else onDeleted();
  }

  return (
    <Dialog open={!!slot} onClose={onClose} title="Delete this slot?">
      {slot && (
        <>
          <p className="text-sm text-mist">
            {formatDate(slot.date, "long")}, {formatTime(slot.start_time)} – {formatTime(slot.end_time)}. To hide it
            temporarily, close it instead.
          </p>
          {error && (
            <div className="mt-4">
              <ErrorBanner message={error} />
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Keep slot
            </button>
            <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
              {busy && <Spinner />} Delete slot
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function AddSlotsDialog({
  open,
  sportId,
  sportName,
  date,
  today,
  defaultPrice,
  onClose,
  onCreated,
}: {
  open: boolean;
  sportId: string;
  sportName: string;
  date: string;
  today: string;
  defaultPrice: number;
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const [mode, setMode] = useState<"bulk" | "single">("bulk");
  const [fromDate, setFromDate] = useState(date);
  const [toDate, setToDate] = useState(date);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [start, setStart] = useState("06:00");
  const [end, setEnd] = useState("22:00");
  const [duration, setDuration] = useState(60);
  const [price, setPrice] = useState(String(defaultPrice));
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [type, setType] = useState<BookingType>("court");
  const [capacity, setCapacity] = useState(String(defaultCapacity(sportName)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const d = date < today ? today : date;
      setFromDate(d);
      setToDate(d);
      setError(null);
      setBusy(false);
      setPrice(String(defaultPrice));
      setEnd(mode === "single" ? "07:00" : "22:00");
      setCapacity(String(defaultCapacity(sportName)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const preview = useMemo(() => {
    if (mode === "single") return 1;
    const endMin = toMinutes(normalizeEndTime(end));
    const perDay = Math.max(0, Math.floor((endMin - toMinutes(start)) / duration));
    let days = 0;
    let d = fromDate;
    for (let i = 0; i <= 120 && d <= toDate; i++) {
      const [y, m, dd] = d.split("-").map(Number);
      const iso = ((new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7) + 1;
      if (weekdays.includes(iso)) days++;
      d = addDaysISO(d, 1);
    }
    return perDay * days;
  }, [mode, start, end, duration, fromDate, toDate, weekdays]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = Number(price);
    if (!Number.isFinite(p) || p < 0) return setError("Enter a price of 0 or more.");
    const endNorm = normalizeEndTime(end);
    if (toMinutes(endNorm) <= toMinutes(start)) return setError("The end time must be after the start time.");
    const cap = Number(capacity);
    if (type === "per_player" && (!Number.isInteger(cap) || cap < 1 || cap > 500)) {
      return setError("Set the maximum players between 1 and 500.");
    }

    setBusy(true);
    setError(null);
    const supabase = getBrowserClient();

    if (mode === "single") {
      if (fromDate < today) {
        setBusy(false);
        return setError("Pick today or a future date.");
      }
      const { error } = await supabase
        .from("slots")
        .insert({
          sport_id: sportId,
          date: fromDate,
          start_time: start,
          end_time: endNorm,
          price: p,
          status,
          booking_type: type,
          capacity: type === "per_player" ? cap : 1,
        });
      setBusy(false);
      if (error) return setError(friendlyError(error));
      return onCreated(`Added ${formatTime(start)} – ${formatTime(endNorm)} on ${formatDate(fromDate)}.`);
    }

    if (weekdays.length === 0) {
      setBusy(false);
      return setError("Pick at least one day of the week.");
    }
    const { data, error } = await supabase.rpc("admin_create_slots", {
      p_sport_id: sportId,
      p_start_date: fromDate,
      p_end_date: toDate,
      p_weekdays: weekdays.length === 7 ? null : weekdays,
      p_start_time: start,
      p_end_time: end,
      p_duration_minutes: duration,
      p_price: p,
      p_status: status,
      p_booking_type: type,
      p_capacity: type === "per_player" ? cap : 1,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    const r = data as { created: number; skipped: number };
    onCreated(
      `Created ${r.created} slot${r.created === 1 ? "" : "s"}${
        r.skipped ? `, skipped ${r.skipped} that overlapped existing slots` : ""
      }.`,
    );
  }

  return (
    <Dialog open={open} onClose={onClose} title={`Add ${sportName} slots`} wide>
      <div className="mb-5 inline-flex rounded-xl border border-navy-600 p-1" role="tablist">
        {(
          [
            ["bulk", "Several slots"],
            ["single", "One slot"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setEnd(m === "single" ? "07:00" : "22:00");
              setError(null);
            }}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium ${mode === m ? "bg-gold text-navy-950" : "text-mist hover:text-chalk"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-4">
        {mode === "bulk" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="from-date" className="label">
                  From
                </label>
                <input
                  id="from-date"
                  type="date"
                  min={today}
                  className="input"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    if (e.target.value > toDate) setToDate(e.target.value);
                  }}
                />
              </div>
              <div>
                <label htmlFor="to-date" className="label">
                  To
                </label>
                <input
                  id="to-date"
                  type="date"
                  min={fromDate}
                  max={addDaysISO(fromDate, 120)}
                  className="input"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>
            <fieldset>
              <legend className="label">On these days</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const on = weekdays.includes(w.n);
                  return (
                    <button
                      key={w.n}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setWeekdays((list) => (on ? list.filter((x) => x !== w.n) : [...list, w.n]))}
                      className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                        on ? "border-gold bg-gold/10 text-gold" : "border-navy-600 text-mist"
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="bulk-start" className="label">
                  First slot starts
                </label>
                <input id="bulk-start" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <label htmlFor="bulk-end" className="label">
                  Last slot ends
                </label>
                <input id="bulk-end" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
              <div>
                <label htmlFor="duration" className="label">
                  Each slot
                </label>
                <select id="duration" className="input" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                  {[30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m < 60 ? `${m} min` : m === 60 ? "1 hour" : `${m / 60} hours`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="single-date" className="label">
                Date
              </label>
              <input id="single-date" type="date" min={today} className="input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="single-start" className="label">
                Starts
              </label>
              <input id="single-start" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label htmlFor="single-end" className="label">
                Ends
              </label>
              <input id="single-end" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
        )}

        <BookingTypeFields
          idPrefix="new"
          type={type}
          onType={setType}
          capacity={capacity}
          onCapacity={setCapacity}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="price" className="label">
              {type === "per_player" ? "Price per player (₹)" : "Price per slot (₹)"}
            </label>
            <input
              id="price"
              type="number"
              min={0}
              step="1"
              inputMode="decimal"
              className="input"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="new-status" className="label">
              Status
            </label>
            <select id="new-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as "open" | "closed")}>
              <option value="open">Open for booking</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-mist">Use 12:00 AM as the end time for slots that run until midnight.</p>

        {error && <ErrorBanner message={error} />}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-sm text-mist">
            {mode === "bulk" ? `Up to ${preview} slot${preview === 1 ? "" : "s"} will be added.` : ""}
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || (mode === "bulk" && preview === 0)}>
              {busy && <Spinner />} {mode === "bulk" ? `Add ${preview} slots` : "Add slot"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

/** Whole court vs per player (group game), plus the player limit. */
function BookingTypeFields({
  idPrefix,
  type,
  onType,
  capacity,
  onCapacity,
  lockType = false,
  minCapacity = 1,
}: {
  idPrefix: string;
  type: BookingType;
  onType: (t: BookingType) => void;
  capacity: string;
  onCapacity: (c: string) => void;
  lockType?: boolean;
  minCapacity?: number;
}) {
  const options: [BookingType, string, string][] = [
    ["court", "Whole court", "One booking takes the slot."],
    ["per_player", "Per player", "A group game. Each player books and pays for a spot."],
  ];
  return (
    <div className="space-y-3">
      <fieldset disabled={lockType}>
        <legend className="label">How it&rsquo;s booked</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map(([value, label, hint]) => (
            <label
              key={value}
              className={`flex cursor-pointer flex-col rounded-xl border px-4 py-3 transition-colors ${
                type === value ? "border-gold bg-gold/10" : "border-navy-600 hover:border-mist/60"
              } ${lockType ? "cursor-not-allowed opacity-70" : ""}`}
            >
              <input
                type="radio"
                name={`${idPrefix}-booking-type`}
                value={value}
                checked={type === value}
                onChange={() => onType(value)}
                className="sr-only"
              />
              <span className={`text-sm font-semibold ${type === value ? "text-gold" : ""}`}>{label}</span>
              <span className="mt-0.5 text-xs text-mist">{hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {type === "per_player" && (
        <div className="sm:max-w-[14rem]">
          <label htmlFor={`${idPrefix}-capacity`} className="label">
            Maximum players
          </label>
          <input
            id={`${idPrefix}-capacity`}
            type="number"
            min={minCapacity}
            max={500}
            step="1"
            inputMode="numeric"
            className="input"
            value={capacity}
            onChange={(e) => onCapacity(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-mist">You can raise or lower this later.</p>
        </div>
      )}
    </div>
  );
}

/** Everyone booked into a slot: names, players, how they paid, and totals. */
function RosterDialog({
  slot,
  sportName,
  onClose,
  onAdd,
}: {
  slot: SlotRow | null;
  sportName: string;
  onClose: () => void;
  onAdd: (slot: SlotRow) => void;
}) {
  const active = slot ? activeBookings(slot) : [];
  const taken = slot ? spotsTaken(slot.bookings) : 0;
  const paid = active.filter((b) => b.payment_status === "verified");
  const cash = paid.filter((b) => b.payment_method === "cash").reduce((n, b) => n + b.amount, 0);
  const upi = paid.filter((b) => b.payment_method !== "cash").reduce((n, b) => n + b.amount, 0);
  const unpaidPlayers = active.filter((b) => b.payment_status !== "verified").reduce((n, b) => n + b.players, 0);

  return (
    <Dialog open={!!slot} onClose={onClose} title="Players" wide>
      {slot && (
        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold">
                {sportName}, {formatDate(slot.date)}, {formatSlot(slot.start_time, slot.end_time)}
              </p>
              <p className="mt-0.5 text-mist">
                {taken} of {slot.capacity} players, {formatINR(slot.price)} each
              </p>
            </div>
            {taken < slot.capacity && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onAdd(slot)}>
                <UserPlus className="h-3.5 w-3.5" aria-hidden /> Add player
              </button>
            )}
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-xl bg-navy-850 px-3 py-2.5">
              <dt className="text-xs text-mist">Collected by UPI</dt>
              <dd className="font-semibold">{formatINR(upi)}</dd>
            </div>
            <div className="rounded-xl bg-navy-850 px-3 py-2.5">
              <dt className="text-xs text-mist">Collected in cash</dt>
              <dd className="font-semibold">{formatINR(cash)}</dd>
            </div>
            <div className={`rounded-xl px-3 py-2.5 ${unpaidPlayers ? "bg-taken/10" : "bg-navy-850"}`}>
              <dt className="text-xs text-mist">Players not yet paid</dt>
              <dd className={`font-semibold ${unpaidPlayers ? "text-taken" : ""}`}>{unpaidPlayers}</dd>
            </div>
          </dl>

          {active.length === 0 ? (
            <p className="mt-5 rounded-xl border border-dashed border-navy-600 px-4 py-6 text-center text-sm text-mist">
              Nobody has booked yet.
            </p>
          ) : (
            <ul className="mt-5 max-h-[50vh] divide-y divide-navy-800 overflow-y-auto rounded-xl border border-navy-700">
              {active.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {b.customer_name}
                      {b.players > 1 && <span className="font-normal text-mist"> + {plural(b.players - 1, "friend")}</span>}
                    </p>
                    <p className="text-xs text-mist">
                      {[
                        b.booking_reference,
                        b.mobile_number ? formatMobile(b.mobile_number) : null,
                        b.source === "admin" ? "added by admin" : null,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{formatINR(b.amount)}</span>
                    {b.payment_status === "verified" ? (
                      <PaymentBadge status={b.payment_status} method={b.payment_method} />
                    ) : (
                      <BookingBadge status={effectiveStatus(b)} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-mist">To confirm, reject or cancel a booking, use the Bookings page.</p>
        </div>
      )}
    </Dialog>
  );
}
