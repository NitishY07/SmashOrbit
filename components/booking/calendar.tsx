"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { toISODate } from "@/lib/format";
import type { AvailableDate } from "@/lib/types";

type Props = {
  year: number;
  month: number; // 0-11
  today: string;
  minMonth: { year: number; month: number };
  maxMonth: { year: number; month: number };
  dates: Record<string, AvailableDate>;
  loading: boolean;
  selected: string | null;
  onSelect: (iso: string) => void;
  onMonthChange: (year: number, month: number) => void;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthIndex(y: number, m: number) {
  return y * 12 + m;
}

export function Calendar({ year, month, today, minMonth, maxMonth, dates, loading, selected, onSelect, onMonthChange }: Props) {
  const first = new Date(Date.UTC(year, month, 1));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7; // Monday-first
  const canPrev = monthIndex(year, month) > monthIndex(minMonth.year, minMonth.month);
  const canNext = monthIndex(year, month) < monthIndex(maxMonth.year, maxMonth.month);
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const anyOpen = Object.values(dates).some((d) => d.available_count > 0);

  const go = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    onMonthChange(d.getUTCFullYear(), d.getUTCMonth());
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="font-display text-2xl font-bold" aria-live="polite">
          {monthLabel}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={!canPrev}
            className="btn btn-secondary btn-sm h-9 w-9 p-0"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={!canNext}
            className="btn btn-secondary btn-sm h-9 w-9 p-0"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-7 gap-1.5 transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-1 text-center text-xs font-medium text-mist">
            <span className="sm:hidden">{w[0]}</span>
            <span className="hidden sm:inline">{w}</span>
          </div>
        ))}
        {Array.from({ length: leading }).map((_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const iso = toISODate(year, month, day);
          const info = dates[iso];
          const isPast = iso < today;
          const isFull = !!info && info.available_count === 0;
          const isOpen = !!info && info.available_count > 0 && !isPast;
          const isSelected = selected === iso;
          const isToday = iso === today;

          let state = "Not available";
          if (isPast) state = "Past date";
          else if (isFull) state = "Fully booked";
          else if (isOpen) state = `${info.available_count} slot${info.available_count === 1 ? "" : "s"} free`;

          return (
            <button
              key={iso}
              type="button"
              disabled={!isOpen}
              onClick={() => onSelect(iso)}
              aria-pressed={isSelected}
              aria-label={`${day} ${monthLabel}, ${state}`}
              className={`relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-semibold transition-colors sm:aspect-[5/4] ${
                isSelected
                  ? "bg-gold text-navy-950"
                  : isOpen
                    ? "border border-gold/35 bg-navy-850 text-chalk hover:border-gold"
                    : isFull
                      ? "border border-taken/25 text-mist/70"
                      : "text-mist/35"
              } ${isToday && !isSelected ? "ring-1 ring-chalk/40" : ""} disabled:cursor-not-allowed`}
            >
              <span className={isPast ? "line-through decoration-mist/30" : ""}>{day}</span>
              {isOpen && (
                <span className={`mt-0.5 hidden text-[11px] font-medium sm:block ${isSelected ? "text-navy-900" : "text-gold"}`}>
                  {info.available_count} free
                </span>
              )}
              {isOpen && <span className={`mt-1 h-1 w-1 rounded-full sm:hidden ${isSelected ? "bg-navy-950" : "bg-gold"}`} />}
              {isFull && !isPast && <span className="mt-0.5 hidden text-[11px] font-medium text-taken sm:block">Full</span>}
              {isFull && !isPast && <span className="mt-1 h-1 w-1 rounded-full bg-taken sm:hidden" />}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-mist">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-gold" /> Slots free
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-taken" /> Fully booked
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-navy-600" /> Not open for booking
        </span>
      </div>

      {!loading && !anyOpen && (
        <p className="mt-4 rounded-xl bg-navy-850 px-4 py-3 text-sm text-mist">
          No dates are open in this month.{" "}
          {canNext ? (
            <button type="button" onClick={() => go(1)} className="font-semibold text-gold underline underline-offset-2">
              See next month
            </button>
          ) : (
            "Check back soon."
          )}
        </p>
      )}
    </div>
  );
}
