"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Banknote, Minus, Plus, Smartphone } from "lucide-react";
import { Dialog } from "@/components/admin/dialog";
import { spotsTaken } from "@/components/admin/status-badge";
import { ErrorBanner, FieldError, Spinner } from "@/components/ui";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatINR, formatSlot, todayISO } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Booking, PaymentMethod, Slot, Sport } from "@/lib/types";
import { validateMobile, validateName } from "@/lib/validation";

/** A slot plus how many spots its active bookings take. */
export type SlotOption = Pick<
  Slot,
  "id" | "sport_id" | "date" | "start_time" | "end_time" | "price" | "status" | "booking_type" | "capacity"
> & { taken: number; sportName?: string };

type SlotWithBookings = Omit<SlotOption, "taken"> & {
  bookings: Pick<Booking, "players" | "booking_status" | "reserved_until">[];
};

export function AddBookingDialog({
  open,
  onClose,
  onDone,
  slot: fixedSlot,
  sports = [],
}: {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  /** When given, the booking is for this slot and the slot picker is hidden. */
  slot?: SlotOption | null;
  sports?: Pick<Sport, "id" | "name">[];
}) {
  const [sportId, setSportId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [options, setOptions] = useState<SlotOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [slotId, setSlotId] = useState("");

  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [players, setPlayers] = useState(1);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState("");
  const [amountEdited, setAmountEdited] = useState(false);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setSportId(fixedSlot?.sport_id ?? sports[0]?.id ?? "");
    setDate(fixedSlot?.date ?? todayISO());
    setSlotId(fixedSlot?.id ?? "");
    setName("");
    setMobile("");
    setPlayers(1);
    setMethod("cash");
    setAmountEdited(false);
    setNote("");
    setTouched(false);
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const loadOptions = useCallback(async () => {
    if (fixedSlot || !open || !sportId || !date) return;
    setOptionsLoading(true);
    const { data, error } = await getBrowserClient()
      .from("slots")
      .select(
        "id, sport_id, date, start_time, end_time, price, status, booking_type, capacity, bookings(players, booking_status, reserved_until)",
      )
      .eq("sport_id", sportId)
      .eq("date", date)
      .order("start_time");
    setOptionsLoading(false);
    if (error) {
      setError(friendlyError(error, "We couldn't load the slots for that day."));
      return;
    }
    const list = ((data ?? []) as SlotWithBookings[]).map(({ bookings, ...sl }) => ({
      ...sl,
      price: Number(sl.price),
      taken: spotsTaken(bookings),
    }));
    setOptions(list);
    setSlotId((current) => {
      if (list.some((o) => o.id === current && o.capacity - o.taken > 0)) return current;
      return list.find((o) => o.capacity - o.taken > 0)?.id ?? "";
    });
  }, [fixedSlot, open, sportId, date]);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const slot = fixedSlot ?? options.find((o) => o.id === slotId) ?? null;
  const isGroup = slot?.booking_type === "per_player";
  const left = slot ? Math.max(0, slot.capacity - slot.taken) : 0;
  const maxPlayers = isGroup ? Math.max(1, Math.min(50, left)) : 1;
  const suggested = slot ? slot.price * (isGroup ? players : 1) : 0;

  useEffect(() => {
    if (!amountEdited) setAmount(String(suggested));
  }, [suggested, amountEdited]);

  useEffect(() => {
    setPlayers((p) => Math.min(Math.max(1, p), maxPlayers));
  }, [maxPlayers]);

  const nameError = validateName(name);
  const mobileError = mobile.trim() ? validateMobile(mobile) : null;
  const sportName = fixedSlot?.sportName ?? sports.find((s) => s.id === sportId)?.name ?? "";
  const full = !!slot && left <= 0;

  const slotLabel = useMemo(
    () => (o: SlotOption) => {
      const time = formatSlot(o.start_time, o.end_time);
      const closed = o.status === "closed" ? ", closed online" : "";
      if (o.booking_type === "per_player") {
        const l = o.capacity - o.taken;
        return `${time}, ${o.taken}/${o.capacity} players${l <= 0 ? " (full)" : ""}${closed}`;
      }
      return `${time}, ${o.taken > 0 ? "booked" : "whole court, free"}${closed}`;
    },
    [],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!slot) return setError("Choose a slot.");
    if (nameError || mobileError) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt < 0) return setError("Enter an amount of 0 or more.");

    setBusy(true);
    setError(null);
    const { data, error } = await getBrowserClient().rpc("admin_add_booking", {
      p_slot_id: slot.id,
      p_customer_name: name.trim(),
      p_mobile_number: mobile.trim() || null,
      p_players: isGroup ? players : 1,
      p_payment_method: method,
      p_amount: amt,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (error) {
      setError(friendlyError(error));
      if (!fixedSlot) loadOptions();
      return;
    }
    const who = isGroup && players > 1 ? `${name.trim()} + ${players - 1}` : name.trim();
    onDone(`Added ${who} (${data as string}), ${formatINR(amt)} paid ${method === "cash" ? "in cash" : "by UPI"}.`);
  }

  return (
    <Dialog open={open} onClose={onClose} title={isGroup ? "Add player" : "Add booking"} wide>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {fixedSlot ? (
          <div className="rounded-xl bg-navy-850 px-4 py-3 text-sm">
            <p className="font-semibold">
              {sportName}, {formatDate(fixedSlot.date)}, {formatSlot(fixedSlot.start_time, fixedSlot.end_time)}
            </p>
            <p className="mt-0.5 text-mist">
              {isGroup ? `${fixedSlot.taken} of ${fixedSlot.capacity} players booked` : fixedSlot.taken > 0 ? "Already booked" : "Whole court"}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1.6fr]">
            <div>
              <label htmlFor="ab-sport" className="label">
                Sport
              </label>
              <select id="ab-sport" className="input" value={sportId} onChange={(e) => setSportId(e.target.value)}>
                {sports.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ab-date" className="label">
                Date
              </label>
              <input id="ab-date" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="ab-slot" className="label">
                Slot
              </label>
              <select
                id="ab-slot"
                className="input"
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
                disabled={optionsLoading || options.length === 0}
              >
                {optionsLoading ? (
                  <option>Loading…</option>
                ) : options.length === 0 ? (
                  <option value="">No slots on this day</option>
                ) : (
                  options.map((o) => (
                    <option key={o.id} value={o.id} disabled={o.capacity - o.taken <= 0}>
                      {slotLabel(o)}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}

        {full && (
          <ErrorBanner
            message={
              isGroup
                ? "This game is full. Raise the maximum players for this slot under Slots, then add the player."
                : "This court is already booked for this time."
            }
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ab-name" className="label">
              Name
            </label>
            <input
              id="ab-name"
              className="input"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={touched && !!nameError}
              aria-describedby="ab-name-error"
            />
            <FieldError id="ab-name-error" message={touched ? nameError : null} />
          </div>
          <div>
            <label htmlFor="ab-mobile" className="label">
              Mobile <span className="font-normal text-mist">(optional)</span>
            </label>
            <input
              id="ab-mobile"
              className="input"
              type="tel"
              inputMode="numeric"
              value={mobile}
              maxLength={14}
              placeholder="98765 43210"
              onChange={(e) => setMobile(e.target.value.replace(/[^\d\s+]/g, ""))}
              aria-invalid={touched && !!mobileError}
              aria-describedby="ab-mobile-error"
            />
            <FieldError id="ab-mobile-error" message={touched ? mobileError : null} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {isGroup && (
            <div>
              <p id="ab-players" className="label">
                Players
              </p>
              <div className="flex items-center gap-3" role="group" aria-labelledby="ab-players">
                <button
                  type="button"
                  className="btn btn-secondary h-11 w-11 p-0"
                  onClick={() => setPlayers((p) => Math.max(1, p - 1))}
                  disabled={players <= 1}
                  aria-label="One player fewer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <output className="w-10 text-center font-display text-2xl font-extrabold">{players}</output>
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
              <p className="mt-1.5 text-xs text-mist">{left} spots left</p>
            </div>
          )}
          <fieldset>
            <legend className="label">Paid by</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["cash", "Cash", Banknote],
                  ["upi", "UPI", Smartphone],
                ] as const
              ).map(([value, label, Icon]) => (
                <label
                  key={value}
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors ${
                    method === value ? "border-gold bg-gold/10 text-gold" : "border-navy-600 text-mist hover:text-chalk"
                  }`}
                >
                  <input
                    type="radio"
                    name="ab-method"
                    value={value}
                    checked={method === value}
                    onChange={() => setMethod(value)}
                    className="sr-only"
                  />
                  <Icon className="h-4 w-4" aria-hidden /> {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <div>
            <label htmlFor="ab-amount" className="label">
              Amount received (₹)
            </label>
            <input
              id="ab-amount"
              type="number"
              min={0}
              step="1"
              inputMode="decimal"
              className="input"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setAmountEdited(true);
              }}
            />
            {slot && Number(amount) !== suggested && (
              <button
                type="button"
                className="mt-1.5 text-xs font-semibold text-gold hover:underline"
                onClick={() => {
                  setAmountEdited(false);
                  setAmount(String(suggested));
                }}
              >
                Use the usual price, {formatINR(suggested)}
              </button>
            )}
          </div>
          <div>
            <label htmlFor="ab-note" className="label">
              Note <span className="font-normal text-mist">(optional)</span>
            </label>
            <input
              id="ab-note"
              className="input"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Paid at the counter"
            />
          </div>
        </div>

        {error && <ErrorBanner message={error} />}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-800 pt-4">
          <p className="text-sm text-mist">The booking is confirmed and marked as paid straight away.</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !slot || full}>
              {busy && <Spinner />} {isGroup ? (players > 1 ? `Add ${players} players` : "Add player") : "Add booking"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
