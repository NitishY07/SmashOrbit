import { TIMEZONE } from "@/lib/config";

/** Today's date (YYYY-MM-DD) at the venue. */
export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function toISODate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** "06:00:00" → "6:00 AM", "24:00:00" → "12:00 AM" */
export function formatTime(t: string): string {
  const [hStr, mStr = "00"] = t.split(":");
  const h = Number(hStr) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function formatSlot(start: string, end: string): string {
  return `${formatTime(start)} – ${formatTime(end)}`;
}

/** "2026-12-01" → "Tue, 1 Dec 2026" */
export function formatDate(iso: string, style: "short" | "long" = "short"): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    weekday: style === "long" ? "long" : "short",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatDateTime(ts: string | null): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIMEZONE,
  }).format(new Date(ts));
}

export function formatINR(value: number | string): string {
  const n = Number(value);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/** "9876543210" → "+91 98765 43210" */
export function formatMobile(m: string | null | undefined): string {
  if (!m) return "—";
  return m.length === 10 ? `+91 ${m.slice(0, 5)} ${m.slice(5)}` : m;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** HTML time inputs give "HH:MM"; "00:00" as an end time means midnight. */
export function normalizeEndTime(end: string): string {
  return end === "00:00" || end === "00:00:00" ? "24:00" : end;
}

export function toInputTime(t: string): string {
  const hm = t.slice(0, 5);
  return hm === "24:00" ? "00:00" : hm;
}
