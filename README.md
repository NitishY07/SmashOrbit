# Smash Orbit – sports slot booking

A booking site for football, badminton and pickleball with UPI QR payments and an admin dashboard.
Built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase and Lucide icons, ready for Vercel.

## What customers do

1. Pick a sport on the home page.
2. Pick a date (only dates with open slots can be chosen; past dates are blocked).
3. Pick a time. Slots show as **available** (green), **booked** (amber) or **closed** (grey).
4. Enter name and mobile number, check the summary, tap **Reserve and pay**.
5. The slot is held for **10 minutes**. They scan the QR code (or tap "Open a UPI app" on a phone), pay, and tap **I have completed payment**.
6. The booking becomes **Payment verification pending**. Once you verify it, their page switches to **Booking confirmed** with the booking ID.

## Group games and cash payments

**Whole court or per player.** Every slot is one of two kinds, set when you add it (and changeable under Edit while nobody has booked):

- **Whole court**: one booking takes the slot. Good for a team booking the full turf or court.
- **Per player**: a group game, for example a football session for up to 18 players at ₹200 each. Every player books and pays separately, and can include friends (up to 10 in one booking), so one person can pay ₹600 for themselves and two friends. The site shows "11 of 18 spots left" and closes the game when it's full. You can raise or lower the maximum at any time (not below the players already booked).

**Seeing who's playing.** On the Slots page, a group game shows "7 / 18 players". Click **Show players** to see everyone booked, who has paid by UPI or cash, and who hasn't paid yet.

**Cash at the venue.** Two ways:

1. **Walk-in who hasn't booked**: on the Slots page click **Add player** (or **Add booking** for a whole-court slot), or use **Add booking** on the Bookings page. Enter the name (mobile is optional), the number of players and the amount received, and choose **Cash**. The booking is confirmed straight away. This works even for closed or already-started slots, but never overfills a game.
2. **Booked online, paid cash instead**: on the Bookings page click **Confirm payment** and choose **Cash at the venue**.

The Overview shows revenue split into UPI and cash.

## What admins do

- **Overview**: totals, confirmed bookings, payments to verify, open slots ahead, revenue from verified payments.
- **Bookings**: filter, search, view details, **Confirm payment**, **Reject** (releases the slot), **Cancel**. Updates live as new bookings arrive.
- **Slots**: pick a sport and day; add one slot or generate many (date range, weekdays, start/end, slot length, price); open/close individually or all at once; edit; delete slots without active bookings.
- **Sports**: enable or disable each sport and edit its short description.
- **Payment settings**: upload or replace the UPI QR code, set UPI ID, payee name, default slot price and payment instructions.

---

## Setup

You need a free [Supabase](https://supabase.com) project, a [Vercel](https://vercel.com) account, and Node.js 18.18+ for local development.

### 1. Create the database

> **Already set up with an earlier version?** Don't run `schema.sql` again. Instead run `supabase/update-002-group-games-and-cash.sql` once in the SQL Editor. It keeps all your slots and bookings.

1. In Supabase, create a new project. Choose the Mumbai region if your customers are in India.
2. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and click **Run**.
   This creates the tables, constraints, security rules, booking functions, the `payment-qr` storage bucket and the three sports.

### 2. Create your admin account

1. Go to **Authentication → Users → Add user → Create new user**. Enter your email and a strong password, and tick **Auto Confirm User**.
2. Back in the SQL Editor, run (with your email):

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

3. Recommended: under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**. Only you need an account.

Repeat step 2 for any other staff who should have admin access.

### 3. Run it locally

```bash
cp .env.example .env.local
# fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
# from Supabase → Project Settings → API
npm install
npm run dev
```

Open http://localhost:3000 for the booking site and http://localhost:3000/admin for the dashboard.

### 4. First things to do in the admin

1. **Payment settings**: upload your UPI QR code, enter your UPI ID and payee name, set a default price.
2. **Slots**: pick a sport, click **Add slots**, and generate a week or a month of slots.
3. Open the booking site and make a test booking end to end.

---

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, click **Add New → Project** and import the repository. The framework preset is detected as Next.js; keep the defaults.
3. Under **Environment Variables**, add:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon (publishable) key |
   | `NEXT_PUBLIC_SITE_NAME` | Your business name, e.g. `Green Turf Arena` |

4. Click **Deploy**.
5. In Supabase, go to **Authentication → URL Configuration** and set **Site URL** to your Vercel URL (e.g. `https://your-app.vercel.app`).

Every push to the main branch redeploys automatically. If you change environment variables later, redeploy for them to take effect.

**No service role key is needed.** The app only uses the public anon key. Admin powers come from signing in, and the database checks them on every request. Never put the service role key in Vercel environment variables with a `NEXT_PUBLIC_` prefix or in any client code.

---

## How the booking rules are enforced

All the important rules live in the database (`supabase/schema.sql`), so they hold no matter what a browser sends.

**One booking per whole-court slot, never more players than a group game allows.** A unique index (`bookings_one_active_per_slot`) allows at most one active booking (reserved, pending verification or confirmed) per whole-court slot, and group games count booked players against the slot's maximum. `reserve_slot` also locks the slot row with `SELECT … FOR UPDATE`, so simultaneous attempts queue up and exactly one succeeds; the others get "Someone else has just booked this slot". This was tested with 30 parallel reservations for the same slot: 1 succeeded, 29 were refused. For an 18-player game, 30 people booking 1 to 3 players each at the same moment filled exactly 18 spots.

**Temporary hold.** A new booking holds its slot for 10 minutes (`reserved_until`). After that it stops blocking the slot immediately (every availability check compares `reserved_until` with the current time) and is marked expired the next time someone reserves that slot. Optionally, schedule `release_expired_reservations()` with pg_cron to tidy up every minute (instructions at the end of the schema file).

**After the customer taps "I have completed payment"**, the booking moves to *Payment verification pending* and keeps the slot until you confirm or reject it. The button never marks anything as paid.

**Only admins verify.** `admin_verify_payment`, `admin_reject_payment` and `admin_cancel_booking` check that the caller is in the `admins` table. Customers can't call them, and Row Level Security blocks customers from reading or changing tables directly.

**Server-side validation.** `reserve_slot` validates the name and mobile number, checks the slot is open, in the future and its sport is enabled, and takes the price from the database, not from the browser. It also limits one mobile number to 2 unpaid holds at a time, so nobody can block the whole day.

**Private booking pages.** Each booking has a secret access token in its link. Without it, the booking page can't be opened, so booking IDs can't be guessed to see someone else's details.

**Paid but the hold expired?** You can still confirm an expired booking from the admin if nobody else has taken the slot. If someone has, you'll see "Someone else has just booked this slot" and should refund the customer.

**Slots with bookings are protected.** A slot with an active booking can't be deleted or have its date or time changed (only its price, which doesn't affect the existing booking). Slots of the same sport can't overlap.

---

## Project structure

```
app/
  page.tsx                     Home page and sport selection
  book/[slug]/page.tsx         Date, time and details (one page, step by step)
  booking/[ref]/page.tsx       Payment, verification pending, confirmation
  admin/login/page.tsx         Admin sign in
  admin/(dashboard)/           Protected admin pages
    page.tsx                   Overview
    bookings/ slots/ sports/ settings/
components/
  booking/                     Customer flow components
  admin/                       Admin components
  court-art.tsx                Court line drawings for each sport
lib/
  supabase/                    Browser, server and middleware clients
  config.ts  format.ts  validation.ts  errors.ts  types.ts
middleware.ts                  Keeps signed-out visitors out of /admin
supabase/schema.sql            Database, security and booking functions
```

## Customising

- **Hold time**: change `reservation_minutes()` in the schema and `RESERVATION_MINUTES` in `lib/config.ts`.
- **Time zone** (default India Standard Time): change `app_local_now()` in the schema and `TIMEZONE` in `lib/config.ts`.
- **Homepage poster**: replace `public/brand/smash-orbit-poster.jpg` with a new image of the same name (square works best).
- **Venue photos and videos** ("Where you'll play"): replace the files in `public/venue/` keeping the same names, or edit the list at the top of `components/venue-gallery.tsx`. Convert phone videos to MP4 (H.264) and keep each under about 5 MB, because iPhone `.MOV` files are large and don't play in every browser. Videos play silently while on screen and pause when scrolled away.
- **Area name** under the gallery: `VENUE_AREA` in `lib/config.ts`. The footer tagline is `TAGLINE` in the same file.
- **Sport photos**: set `image_url` on a sport in the Supabase table editor to show a photo instead of the court drawing.
- **Colours and fonts**: `tailwind.config.ts` and `app/layout.tsx`.
- **Adding a sport later**: insert a row into `sports` with a unique `slug`. It gets a generic court drawing unless you add one in `components/court-art.tsx`.

## Testing checklist before going live

1. Make a booking on your phone, scan the QR code, pay ₹1 as a test (set a test slot to ₹1), tap "I have completed payment".
2. In the admin, confirm the payment and check the customer page switches to confirmed within 15 seconds.
3. Open the same slot in two browsers and reserve it in both at the same moment: one gets the booking, the other an error.
4. Reserve a slot and wait 10 minutes without paying: the page shows "Reservation expired" and the slot is bookable again.
5. Reject a payment: the slot becomes available again and the customer sees "Payment couldn't be verified".
6. Close a slot and disable a sport: check they disappear or show as closed on the site.
7. Sign out and visit `/admin`: you're sent to the sign-in page.

## Troubleshooting

- **"Missing NEXT_PUBLIC_SUPABASE_URL…"**: the environment variables aren't set (locally in `.env.local`, or in Vercel, followed by a redeploy).
- **Admin sign-in says the account doesn't have admin access**: run the `insert into public.admins …` query with the exact email.
- **QR upload fails with a permission error**: check the `payment-qr` bucket exists under Storage. If the storage policies in the schema failed to create on your project, add them under **Storage → Policies** for the `payment-qr` bucket: allow INSERT, UPDATE, DELETE and SELECT for authenticated users with the expression `public.is_admin()`.
- **Bookings page doesn't update live**: check **Database → Publications → supabase_realtime** includes the `bookings` table. The page still works with the Refresh button.
