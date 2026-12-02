import { RESERVATION_MINUTES } from "@/lib/config";

const MESSAGES: Record<string, string> = {
  INVALID_NAME: "Enter your full name using letters (2–80 characters).",
  INVALID_MOBILE: "Enter a valid 10-digit mobile number.",
  SLOT_NOT_FOUND: "This slot no longer exists. Pick another time.",
  SLOT_CLOSED: "This slot was just closed. Pick another time.",
  SLOT_TAKEN: "Someone else has just booked this slot. Pick another time.",
  SLOT_IN_PAST: "This slot has already started. Pick a later time.",
  SPORT_UNAVAILABLE: "Bookings for this sport are paused right now.",
  TOO_MANY_HOLDS:
    "This mobile number already has 2 unpaid reservations. Pay for one or wait for them to expire, then try again.",
  BOOKING_NOT_FOUND: "We couldn't find this booking. Check that you opened the full link.",
  RESERVATION_EXPIRED: `Your ${RESERVATION_MINUTES}-minute hold ran out before you confirmed payment.`,
  BOOKING_CANCELLED: "This booking is already cancelled.",
  BOOKING_CONFIRMED: "This booking is already confirmed. Cancel it instead if needed.",
  NOT_AUTHORIZED: "Sign in with an admin account to do that.",
  SLOT_HAS_BOOKING:
    "This slot has an active booking. Cancel that booking first, then change or delete the slot.",
  SLOT_DELETED: "The slot for this booking was deleted, so it can't be confirmed.",
  INVALID_DATE_RANGE: "Pick an end date on or after the start date, no more than 120 days later.",
  DATE_IN_PAST: "Start from today or a future date.",
  INVALID_DURATION: "Slot length must be between 15 minutes and 8 hours.",
  INVALID_TIME_RANGE: "The last end time must be after the first start time, with room for at least one slot.",
  INVALID_PRICE: "Price can't be negative.",
  INVALID_STATUS: "Choose open or closed.",
  SPORT_NOT_FOUND: "That sport no longer exists.",
  SLOT_FULL: "This game is full. Pick another time.",
  INVALID_PLAYERS: "Choose a valid number of players.",
  INVALID_CAPACITY: "Set the maximum players between 1 and 500.",
  INVALID_BOOKING_TYPE: "Choose whole court or per player.",
  INVALID_PAYMENT_METHOD: "Choose UPI or cash.",
  SLOT_TYPE_CHANGED:
    "This slot was switched between whole court and per player after the booking was made, so it can't be confirmed.",
};

type MaybeError = { message?: string; code?: string; details?: string | null } | null | undefined;

export function friendlyError(err: unknown, fallback = "Something went wrong. Try again."): string {
  const e = err as MaybeError;
  if (!e) return fallback;
  if (e.code === "23P01") return "This time overlaps another slot for the same sport and date.";
  if (e.code === "23505") return "A slot already starts at this time for this sport and date.";
  if (e.code === "23514") return "Check the values: the end time must be after the start time, and the price can't be negative.";
  if (e.code === "42501") return "Your account doesn't have permission to do that.";
  if (e.message === "NOT_ENOUGH_SPOTS") {
    const left = Number(e.details);
    if (Number.isFinite(left)) {
      return left === 0
        ? "This game is now full. Pick another time."
        : `Only ${left} spot${left === 1 ? "" : "s"} left for this time. Choose fewer players.`;
    }
    return "There aren't enough spots left for that many players.";
  }
  if (e.message === "CAPACITY_BELOW_BOOKED") {
    return `${e.details ?? "More"} players are already booked. Set the maximum to at least that many.`;
  }
  if (e.message && MESSAGES[e.message]) return MESSAGES[e.message];
  if (e.message && /fetch|network/i.test(e.message)) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  return e.message || fallback;
}

export function errorCode(err: unknown): string | undefined {
  return (err as MaybeError)?.message;
}
