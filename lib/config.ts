export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "Smash Orbit";

export const TAGLINE = "Play. Connect. Grow.";

/** Shown under the venue gallery and in page descriptions. */
export const VENUE_AREA = "Vasai–Virar";

/** Must match public.reservation_minutes() in supabase/schema.sql */
export const RESERVATION_MINUTES = 10;

/** Most players one online booking can include in a group game. Must match reserve_slot(). */
export const MAX_PLAYERS_PER_BOOKING = 10;

/** Venue time zone. Must match public.app_local_now() in the schema. */
export const TIMEZONE = "Asia/Kolkata";

export const QR_BUCKET = "payment-qr";

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local and fill them in.",
    );
  }
  return { url, anonKey };
}
