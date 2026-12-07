"use client";

import { formatINR, formatTime } from "@/lib/format";
import type { PublicSlot } from "@/lib/types";

type Props = {
  slots: PublicSlot[];
  selectedId: string | null;
  onSelect: (slot: PublicSlot) => void;
};

export function SlotPicker({ slots, selectedId, onSelect }: Props) {
  return (
    <div>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {slots.map((slot) => {
          const selected = slot.id === selectedId;
          const available = slot.availability === "available";
          const group = slot.booking_type === "per_player";
          const label =
            slot.availability === "booked"
              ? group
                ? "Full"
                : "Booked"
              : slot.availability === "closed"
                ? "Closed"
                : group
                  ? `${formatINR(slot.price)} / player`
                  : formatINR(slot.price);
          return (
            <li key={slot.id}>
              <button
                type="button"
                disabled={!available}
                onClick={() => onSelect(slot)}
                aria-pressed={selected}
                className={`flex w-full flex-col items-start rounded-xl border px-4 py-3 text-left transition-colors ${
                  selected
                    ? "border-gold bg-gold text-navy-950"
                    : available
                      ? "border-gold/40 bg-navy-850 hover:border-gold"
                      : slot.availability === "booked"
                        ? "cursor-not-allowed border-taken/30 bg-taken/[0.06] text-chalk/60"
                        : "cursor-not-allowed border-navy-700 bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(174,187,227,0.08)_6px_12px)] text-mist/60"
                }`}
              >
                <span className="text-[15px] font-semibold">
                  {formatTime(slot.start_time)}
                  <span className="font-normal opacity-70"> – {formatTime(slot.end_time)}</span>
                </span>
                <span
                  className={`mt-1 text-sm ${
                    selected
                      ? "font-semibold text-navy-900"
                      : available
                        ? "text-gold"
                        : slot.availability === "booked"
                          ? "text-taken"
                          : "text-mist"
                  }`}
                >
                  {label}
                </span>
                {group && slot.availability === "available" && (
                  <span className={`mt-0.5 text-xs ${selected ? "text-navy-800" : "text-mist"}`}>
                    {slot.spots_left} of {slot.capacity} spots left
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-mist">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-gold/60 bg-navy-850" /> Available
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-taken/50 bg-taken/10" /> Booked or full
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-navy-600" /> Closed
        </span>
      </div>
    </div>
  );
}
