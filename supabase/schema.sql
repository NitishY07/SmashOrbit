-- =====================================================================
--  Smash Orbit – Supabase database schema
--
--  Run this whole file ONCE in Supabase → SQL Editor → New query → Run.
--  It creates tables, constraints, Row Level Security, the booking
--  functions (RPCs), the QR-code storage bucket and the three sports.
--
--  Design notes
--  * Customers never touch tables directly. They call SECURITY DEFINER
--    functions (get_slots, reserve_slot, submit_payment, get_booking),
--    which validate everything on the server.
--  * Two kinds of slot:
--      - "court": one booking takes the whole slot (enforced by the
--        partial unique index bookings_one_active_per_slot).
--      - "per_player": a group game for up to `capacity` players. Each
--        booking takes `players` spots and pays for them separately.
--    reserve_slot locks the slot row (SELECT ... FOR UPDATE), so
--    simultaneous attempts are serialised and a slot is never overfilled.
--  * Admins can add bookings directly (e.g. cash paid at the venue);
--    these are confirmed straight away with payment_method = 'cash'.
--  * A new booking holds the slot for 10 minutes (status "reserved").
--    When the customer taps "I have completed payment" it becomes
--    "pending_verification" and keeps the slot until an admin confirms
--    or rejects it. Expired holds stop counting immediately (every query
--    checks reserved_until) and are marked "expired" the next time
--    anyone tries to reserve that slot.
--  * Only admins (rows in public.admins) can verify payments, edit
--    slots, sports and settings. This is enforced by RLS and by
--    is_admin() checks inside every admin function.
--  * Times are in India Standard Time (Asia/Kolkata). Change
--    app_local_now() if your venue is elsewhere.
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Current local wall-clock time at the venue.
create or replace function public.app_local_now()
returns timestamp
language sql stable
as $$ select (now() at time zone 'Asia/Kolkata') $$;

-- How long a new booking holds a slot while the customer pays.
-- Keep RESERVATION_MINUTES in lib/config.ts in sync if you change it.
create or replace function public.reservation_minutes()
returns int
language sql immutable
as $$ select 10 $$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table public.sports (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 2 and 40),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  description text check (description is null or char_length(description) <= 160),
  image_url   text,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.slots (
  id         uuid primary key default gen_random_uuid(),
  sport_id   uuid not null references public.sports(id) on delete cascade,
  date       date not null,
  start_time time not null,
  end_time   time not null,           -- '24:00' is allowed for slots ending at midnight
  price      numeric(10,2) not null check (price >= 0 and price <= 1000000),
  status     text not null default 'open' check (status in ('open', 'closed')),
  -- 'court' = one booking takes the slot; 'per_player' = group game
  booking_type text not null default 'court' check (booking_type in ('court', 'per_player')),
  -- players allowed (always 1 for a court slot); price is per player
  -- for a group game
  capacity   int not null default 1 check (capacity between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint slots_end_after_start check (end_time > start_time),
  constraint slots_court_capacity check (booking_type = 'per_player' or capacity = 1),
  constraint slots_unique_start unique (sport_id, date, start_time),
  -- No two slots of the same sport may overlap in time.
  constraint slots_no_overlap exclude using gist (
    sport_id with =,
    tsrange(date + start_time, date + end_time, '[)') with &&
  )
);

create index slots_sport_date_idx on public.slots (sport_id, date, start_time);
create index slots_date_idx on public.slots (date);

create trigger slots_updated_at before update on public.slots
  for each row execute function public.set_updated_at();

create table public.bookings (
  id                   uuid primary key default gen_random_uuid(),
  booking_reference    text not null unique,
  -- Secret given only to the customer who made the booking; required to
  -- view the booking or submit payment, so references can't be guessed.
  access_token         uuid not null default gen_random_uuid(),
  customer_name        text not null check (char_length(customer_name) between 2 and 80),
  -- optional only for bookings an admin adds (e.g. a cash walk-in)
  mobile_number        text constraint bookings_mobile_format
                       check (mobile_number is null or mobile_number ~ '^[6-9][0-9]{9}$'),
  sport_id             uuid not null references public.sports(id) on delete restrict,
  -- slot_id is cleared if an admin deletes a slot that only has old
  -- (expired / cancelled) bookings. The snapshot columns keep the history.
  slot_id              uuid references public.slots(id) on delete set null,
  slot_date            date not null,
  start_time           time not null,
  end_time             time not null,
  -- spots this booking takes (always 1 for a court slot)
  players              int not null default 1 check (players between 1 and 50),
  -- true when the booking takes the whole slot (court), false for a
  -- spot in a group game
  exclusive            boolean not null default true,
  amount               numeric(10,2) not null check (amount >= 0),
  payment_status       text not null default 'pending'
                       check (payment_status in ('pending', 'submitted', 'verified', 'rejected')),
  booking_status       text not null default 'reserved'
                       check (booking_status in ('reserved', 'pending_verification', 'confirmed', 'cancelled', 'expired')),
  -- true while this booking occupies its slot
  payment_method       text check (payment_method in ('upi', 'cash')),
  -- 'online' = the customer booked; 'admin' = added from the dashboard
  source               text not null default 'online' check (source in ('online', 'admin')),
  holds_slot           boolean generated always as
                       (booking_status in ('reserved', 'pending_verification', 'confirmed')) stored,
  reserved_until       timestamptz,
  payment_submitted_at timestamptz,
  verified_at          timestamptz,
  verified_by          uuid references auth.users(id) on delete set null,
  cancelled_at         timestamptz,
  admin_note           text check (admin_note is null or char_length(admin_note) <= 500),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint bookings_mobile_required check (source = 'admin' or mobile_number is not null)
);

-- A court slot has at most one active booking. (Group games are limited
-- by capacity inside reserve_slot / admin_add_booking.)
create unique index bookings_one_active_per_slot
  on public.bookings (slot_id) where holds_slot and exclusive;

create index bookings_created_at_idx on public.bookings (created_at desc);
create index bookings_status_idx     on public.bookings (booking_status);
create index bookings_mobile_idx     on public.bookings (mobile_number);
create index bookings_sport_idx      on public.bookings (sport_id);
create index bookings_slot_date_idx  on public.bookings (slot_date);

create trigger bookings_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

create table public.admin_settings (
  id                   int primary key default 1 check (id = 1),  -- single row
  upi_id               text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,64}$'),
  payee_name           text check (payee_name is null or char_length(payee_name) <= 80),
  qr_code_url          text,
  payment_instructions text check (payment_instructions is null or char_length(payment_instructions) <= 1000),
  default_slot_price   numeric(10,2) not null default 500 check (default_slot_price >= 0),
  updated_at           timestamptz not null default now()
);

create trigger admin_settings_updated_at before update on public.admin_settings
  for each row execute function public.set_updated_at();

insert into public.admin_settings (id, payment_instructions)
values (1, 'Scan the QR code with any UPI app (Google Pay, PhonePe, Paytm), pay the exact amount shown, then tap "I have completed payment".');

-- Users listed here are administrators.
create table public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

-- ---------------------------------------------------------------------
-- Slot capacity helpers
--
-- Every slot has a capacity. A "court" slot has capacity 1 and each
-- booking takes it whole. A "per_player" slot (group game) has a
-- capacity of N players; each booking takes as many spots as its
-- "players" count, until the game is full.
-- ---------------------------------------------------------------------

-- Spots taken by active bookings (confirmed, awaiting verification, or
-- a hold that hasn't run out). Optionally ignores one booking.
create or replace function public.slot_spots_taken(p_slot_id uuid, p_exclude_booking uuid default null)
returns int
language sql stable security definer
set search_path = public
as $$
  select coalesce(sum(b.players), 0)::int
  from public.bookings b
  where b.slot_id = p_slot_id
    and (p_exclude_booking is null or b.id <> p_exclude_booking)
    and (b.booking_status in ('pending_verification', 'confirmed')
         or (b.booking_status = 'reserved' and b.reserved_until > now()))
$$;

create or replace function public.slot_has_active_booking(p_slot_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$ select public.slot_spots_taken(p_slot_id) > 0 $$;

-- Short, readable, unique reference, e.g. SO-7KQ2MX
create or replace function public.new_booking_reference()
returns text
language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_ref text;
begin
  loop
    v_ref := 'SO-' || substr(translate(upper(encode(decode(md5(gen_random_uuid()::text), 'hex'), 'base64')), '+/=0O1IL', ''), 1, 6);
    exit when char_length(v_ref) = 9
          and not exists (select 1 from public.bookings b where b.booking_reference = v_ref);
  end loop;
  return v_ref;
end $$;

-- A slot with active bookings can't be moved, deleted or switched between
-- court and group game, and its player limit can't drop below the
-- players already booked.
create or replace function public.guard_slot_changes()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_taken int;
begin
  if tg_op = 'DELETE' then
    if public.slot_has_active_booking(old.id) then
      raise exception 'SLOT_HAS_BOOKING';
    end if;
    return old;
  end if;

  v_taken := public.slot_spots_taken(old.id);
  if v_taken > 0 then
    if (new.sport_id, new.date, new.start_time, new.end_time, new.booking_type)
         is distinct from (old.sport_id, old.date, old.start_time, old.end_time, old.booking_type) then
      raise exception 'SLOT_HAS_BOOKING';
    end if;
    if new.capacity < v_taken then
      raise exception 'CAPACITY_BELOW_BOOKED' using detail = v_taken::text;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Customer functions
-- ---------------------------------------------------------------------

-- Dates in a range that have open, future slots, with how many still
-- have room.
create or replace function public.get_available_dates(p_sport_id uuid, p_from date, p_to date)
returns table (slot_date date, available_count int, total_count int)
language sql stable security definer
set search_path = public
as $$
  select
    sl.date as slot_date,
    (count(*) filter (where public.slot_spots_taken(sl.id) < sl.capacity))::int as available_count,
    count(*)::int as total_count
  from public.slots sl
  join public.sports sp on sp.id = sl.sport_id and sp.is_active
  where sl.sport_id = p_sport_id
    and sl.status = 'open'
    and sl.date >= greatest(p_from, public.app_local_now()::date)
    and sl.date <= least(p_to, p_from + 62)
    and (sl.date + sl.start_time) > public.app_local_now()
  group by sl.date
  order by sl.date
$$;

-- All future slots for one sport on one date, with their status and,
-- for group games, how many spots are left.
create or replace function public.get_slots(p_sport_id uuid, p_date date)
returns table (
  id uuid, start_time time, end_time time, price numeric, availability text,
  booking_type text, capacity int, spots_left int
)
language sql stable security definer
set search_path = public
as $$
  select
    sl.id, sl.start_time, sl.end_time, sl.price,
    case
      when sl.status = 'closed' then 'closed'
      when x.taken >= sl.capacity then 'booked'
      else 'available'
    end as availability,
    sl.booking_type,
    sl.capacity,
    greatest(sl.capacity - x.taken, 0) as spots_left
  from public.slots sl
  join public.sports sp on sp.id = sl.sport_id and sp.is_active
  cross join lateral (select public.slot_spots_taken(sl.id) as taken) x
  where sl.sport_id = p_sport_id
    and sl.date = p_date
    and (sl.date + sl.start_time) > public.app_local_now()
  order by sl.start_time
$$;

-- Marks reservations whose hold has run out as expired. Safe to run any
-- time; optionally schedule it with pg_cron (see the end of schema.sql).
create or replace function public.release_expired_reservations()
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update public.bookings
     set booking_status = 'expired'
   where booking_status = 'reserved'
     and reserved_until <= now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Reserve a slot (or spots in a group game). Price, date and time always
-- come from the database, never from the browser.
create or replace function public.reserve_slot(
  p_slot_id       uuid,
  p_customer_name text,
  p_mobile_number text,
  p_players       int default 1
)
returns table (booking_reference text, access_token uuid, reserved_until timestamptz)
language plpgsql security definer
set search_path = public
as $$
declare
  v_name    text := btrim(regexp_replace(coalesce(p_customer_name, ''), '\s+', ' ', 'g'));
  v_mobile  text := regexp_replace(coalesce(p_mobile_number, ''), '[^0-9]', '', 'g');
  v_players int  := coalesce(p_players, 1);
  v_slot    public.slots%rowtype;
  v_active  boolean;
  v_left    int;
  v_row     public.bookings%rowtype;
begin
  -- Accept +91 / 0 prefixes, store plain 10 digits.
  if char_length(v_mobile) = 12 and left(v_mobile, 2) = '91' then
    v_mobile := right(v_mobile, 10);
  elsif char_length(v_mobile) = 11 and left(v_mobile, 1) = '0' then
    v_mobile := right(v_mobile, 10);
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name ~ '[0-9<>{}\[\]\\]' then
    raise exception 'INVALID_NAME';
  end if;
  if v_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'INVALID_MOBILE';
  end if;

  -- Lock the slot: concurrent reservations for it now queue up here.
  select * into v_slot from public.slots where id = p_slot_id for update;
  if not found then
    raise exception 'SLOT_NOT_FOUND';
  end if;
  if v_slot.status <> 'open' then
    raise exception 'SLOT_CLOSED';
  end if;

  select is_active into v_active from public.sports where id = v_slot.sport_id;
  if not coalesce(v_active, false) then
    raise exception 'SPORT_UNAVAILABLE';
  end if;

  if (v_slot.date + v_slot.start_time) <= public.app_local_now() then
    raise exception 'SLOT_IN_PAST';
  end if;

  if v_slot.booking_type = 'court' then
    v_players := 1;
  elsif v_players < 1 or v_players > 10 then
    raise exception 'INVALID_PLAYERS';
  end if;

  -- Free this slot from any hold that has run out.
  update public.bookings b
     set booking_status = 'expired'
   where b.slot_id = p_slot_id
     and b.booking_status = 'reserved'
     and b.reserved_until <= now();

  v_left := v_slot.capacity - public.slot_spots_taken(p_slot_id);
  if v_left <= 0 then
    if v_slot.booking_type = 'court' then
      raise exception 'SLOT_TAKEN';
    end if;
    raise exception 'SLOT_FULL';
  end if;
  if v_players > v_left then
    raise exception 'NOT_ENOUGH_SPOTS' using detail = v_left::text;
  end if;

  -- Stop one number from holding many slots without paying.
  if (select count(*) from public.bookings b
       where b.mobile_number = v_mobile
         and b.booking_status = 'reserved'
         and b.reserved_until > now()) >= 2 then
    raise exception 'TOO_MANY_HOLDS';
  end if;

  begin
    insert into public.bookings (
      booking_reference, customer_name, mobile_number, sport_id, slot_id,
      slot_date, start_time, end_time, players, exclusive, amount, reserved_until
    ) values (
      public.new_booking_reference(), v_name, v_mobile, v_slot.sport_id, v_slot.id,
      v_slot.date, v_slot.start_time, v_slot.end_time, v_players,
      v_slot.booking_type = 'court', v_slot.price * v_players,
      now() + make_interval(mins => public.reservation_minutes())
    )
    returning * into v_row;
  exception when unique_violation then
    raise exception 'SLOT_TAKEN';
  end;

  return query select v_row.booking_reference, v_row.access_token, v_row.reserved_until;
end $$;

-- Booking details for the customer who holds the access token.
create or replace function public.get_booking(p_reference text, p_token uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
  v_sport public.sports%rowtype;
  s public.admin_settings%rowtype;
begin
  select * into b from public.bookings
   where booking_reference = upper(btrim(p_reference)) and access_token = p_token;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;

  select * into v_sport from public.sports where id = b.sport_id;
  select * into s from public.admin_settings where id = 1;

  return jsonb_build_object(
    'booking_reference', b.booking_reference,
    'customer_name',     b.customer_name,
    'mobile_number',     b.mobile_number,
    'sport_name',        v_sport.name,
    'sport_slug',        v_sport.slug,
    'slot_date',         b.slot_date,
    'start_time',        b.start_time,
    'end_time',          b.end_time,
    'players',           b.players,
    'per_player',        not b.exclusive,
    'amount',            b.amount,
    'payment_status',    b.payment_status,
    'payment_method',    b.payment_method,
    'booking_status',    case when b.booking_status = 'reserved' and b.reserved_until <= now()
                              then 'expired' else b.booking_status end,
    'reserved_until',    b.reserved_until,
    'admin_note',        case when b.booking_status = 'cancelled' then b.admin_note end,
    'created_at',        b.created_at,
    'server_now',        now(),
    'payment', jsonb_build_object(
      'upi_id',               s.upi_id,
      'payee_name',           s.payee_name,
      'qr_code_url',          s.qr_code_url,
      'payment_instructions', s.payment_instructions
    )
  );
end $$;

-- Customer says they have paid. This does NOT mark the booking as paid;
-- it only moves it to "pending_verification" for an admin to check.
create or replace function public.submit_payment(p_reference text, p_token uuid)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings
   where booking_reference = upper(btrim(p_reference)) and access_token = p_token
   for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;

  if b.booking_status in ('pending_verification', 'confirmed') then
    return b.booking_status;  -- already done; tapping twice is harmless
  end if;

  if b.booking_status = 'cancelled' then
    raise exception 'BOOKING_CANCELLED';
  end if;

  if b.booking_status = 'expired' or b.reserved_until <= now() then
    raise exception 'RESERVATION_EXPIRED';
  end if;

  update public.bookings
     set booking_status = 'pending_verification',
         payment_status = 'submitted',
         payment_method = 'upi',
         payment_submitted_at = now()
   where id = b.id;

  return 'pending_verification';
end $$;

-- ---------------------------------------------------------------------
-- Admin functions (every one checks is_admin())
-- ---------------------------------------------------------------------

-- Confirm a payment. p_method records how it was paid: 'upi' or 'cash'
-- (for a customer who reserved online but paid at the venue).
create or replace function public.admin_verify_payment(p_booking_id uuid, p_method text default 'upi')
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_slot_id uuid;
  v_slot public.slots%rowtype;
  b public.bookings%rowtype;
  v_holding boolean;
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if p_method is null or p_method not in ('upi', 'cash') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;

  select slot_id into v_slot_id from public.bookings where id = p_booking_id;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_slot_id is null then
    raise exception 'SLOT_DELETED';
  end if;

  -- Same lock order as reserve_slot (slot first) to avoid deadlocks.
  select * into v_slot from public.slots where id = v_slot_id for update;
  select * into b from public.bookings where id = p_booking_id for update;

  if b.booking_status = 'confirmed' then
    return;
  end if;
  if b.booking_status = 'cancelled' then
    raise exception 'BOOKING_CANCELLED';
  end if;

  -- A booking whose hold ran out (the customer may have paid just as it
  -- expired) can only be revived if there's still room in the slot.
  v_holding := b.booking_status = 'pending_verification'
               or (b.booking_status = 'reserved' and b.reserved_until > now());
  if not v_holding then
    if b.exclusive <> (v_slot.booking_type = 'court') then
      raise exception 'SLOT_TYPE_CHANGED';
    end if;
    if public.slot_spots_taken(v_slot.id, b.id) + b.players > v_slot.capacity then
      raise exception using message = case when b.exclusive then 'SLOT_TAKEN' else 'SLOT_FULL' end;
    end if;
  end if;

  begin
    update public.bookings
       set booking_status = 'confirmed',
           payment_status = 'verified',
           payment_method = p_method,
           verified_at    = now(),
           verified_by    = auth.uid()
     where id = p_booking_id;
  exception when unique_violation then
    raise exception 'SLOT_TAKEN';
  end;
end $$;

create or replace function public.admin_reject_payment(p_booking_id uuid, p_note text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select * into b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if b.booking_status = 'confirmed' then
    raise exception 'BOOKING_CONFIRMED';
  end if;
  if b.booking_status = 'cancelled' then
    raise exception 'BOOKING_CANCELLED';
  end if;

  update public.bookings
     set payment_status = 'rejected',
         booking_status = 'cancelled',
         cancelled_at   = now(),
         admin_note     = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_booking_id;
end $$;

create or replace function public.admin_cancel_booking(p_booking_id uuid, p_note text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select * into b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if b.booking_status = 'cancelled' then
    raise exception 'BOOKING_CANCELLED';
  end if;

  update public.bookings
     set booking_status = 'cancelled',
         cancelled_at   = now(),
         admin_note     = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_booking_id;
end $$;

-- Record a booking the admin takes directly, e.g. a player who paid cash
-- at the venue. It's confirmed and paid straight away. Works on closed
-- or already-started slots too, but never overfills a slot.
create or replace function public.admin_add_booking(
  p_slot_id        uuid,
  p_customer_name  text,
  p_mobile_number  text default null,
  p_players        int default 1,
  p_payment_method text default 'cash',
  p_amount         numeric default null,
  p_note           text default null
)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_name    text := btrim(regexp_replace(coalesce(p_customer_name, ''), '\s+', ' ', 'g'));
  v_mobile  text := nullif(regexp_replace(coalesce(p_mobile_number, ''), '[^0-9]', '', 'g'), '');
  v_players int  := coalesce(p_players, 1);
  v_slot    public.slots%rowtype;
  v_left    int;
  v_ref     text;
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;
  if v_mobile is not null then
    if char_length(v_mobile) = 12 and left(v_mobile, 2) = '91' then
      v_mobile := right(v_mobile, 10);
    elsif char_length(v_mobile) = 11 and left(v_mobile, 1) = '0' then
      v_mobile := right(v_mobile, 10);
    end if;
    if v_mobile !~ '^[6-9][0-9]{9}$' then
      raise exception 'INVALID_MOBILE';
    end if;
  end if;
  if p_payment_method is null or p_payment_method not in ('upi', 'cash') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  if p_amount is not null and p_amount < 0 then
    raise exception 'INVALID_PRICE';
  end if;

  select * into v_slot from public.slots where id = p_slot_id for update;
  if not found then
    raise exception 'SLOT_NOT_FOUND';
  end if;

  if v_slot.booking_type = 'court' then
    v_players := 1;
  elsif v_players < 1 or v_players > 50 then
    raise exception 'INVALID_PLAYERS';
  end if;

  update public.bookings b
     set booking_status = 'expired'
   where b.slot_id = p_slot_id
     and b.booking_status = 'reserved'
     and b.reserved_until <= now();

  v_left := v_slot.capacity - public.slot_spots_taken(p_slot_id);
  if v_slot.booking_type = 'court' and v_left <= 0 then
    raise exception 'SLOT_TAKEN';
  end if;
  if v_players > v_left then
    raise exception 'NOT_ENOUGH_SPOTS' using detail = greatest(v_left, 0)::text;
  end if;

  v_ref := public.new_booking_reference();
  begin
    insert into public.bookings (
      booking_reference, customer_name, mobile_number, sport_id, slot_id,
      slot_date, start_time, end_time, players, exclusive, amount,
      payment_status, booking_status, payment_method, source,
      verified_at, verified_by, admin_note, reserved_until
    ) values (
      v_ref, v_name, v_mobile, v_slot.sport_id, v_slot.id,
      v_slot.date, v_slot.start_time, v_slot.end_time, v_players,
      v_slot.booking_type = 'court', coalesce(p_amount, v_slot.price * v_players),
      'verified', 'confirmed', p_payment_method, 'admin',
      now(), auth.uid(), nullif(btrim(coalesce(p_note, '')), ''), null
    );
  exception when unique_violation then
    raise exception 'SLOT_TAKEN';
  end;

  return v_ref;
end $$;

-- Create many slots at once, e.g. 06:00–22:00 in 60-minute slots for
-- every weekday of a month. Slots that would overlap existing ones are
-- skipped. Pass p_end_time = '00:00' or '24:00' for "until midnight".
-- p_booking_type 'court' = one booking per slot; 'per_player' = a group
-- game with p_capacity players.
create or replace function public.admin_create_slots(
  p_sport_id         uuid,
  p_start_date       date,
  p_end_date         date,
  p_weekdays         int[],      -- ISO weekdays 1=Mon..7=Sun; null = every day
  p_start_time       time,
  p_end_time         time,
  p_duration_minutes int,
  p_price            numeric,
  p_status           text default 'open',
  p_booking_type     text default 'court',
  p_capacity         int default 1
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_day      date;
  v_start    int := extract(hour from p_start_time)::int * 60 + extract(minute from p_start_time)::int;
  v_end      int := extract(hour from p_end_time)::int * 60 + extract(minute from p_end_time)::int;
  v_m        int;
  v_price    numeric := p_price;
  v_capacity int := case when p_booking_type = 'court' then 1 else p_capacity end;
  v_created  int := 0;
  v_skipped  int := 0;
  v_rows     int;
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if v_end = 0 then v_end := 1440; end if;  -- "00:00" means midnight at the end of the day

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date
     or p_end_date - p_start_date > 120 then
    raise exception 'INVALID_DATE_RANGE';
  end if;
  if p_start_date < public.app_local_now()::date then
    raise exception 'DATE_IN_PAST';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 15 or p_duration_minutes > 480 then
    raise exception 'INVALID_DURATION';
  end if;
  if v_end <= v_start or v_end - v_start < p_duration_minutes then
    raise exception 'INVALID_TIME_RANGE';
  end if;
  if p_status not in ('open', 'closed') then
    raise exception 'INVALID_STATUS';
  end if;
  if p_booking_type is null or p_booking_type not in ('court', 'per_player') then
    raise exception 'INVALID_BOOKING_TYPE';
  end if;
  if v_capacity is null or v_capacity < 1 or v_capacity > 500 then
    raise exception 'INVALID_CAPACITY';
  end if;
  if v_price is null then
    select default_slot_price into v_price from public.admin_settings where id = 1;
  end if;
  if v_price < 0 then
    raise exception 'INVALID_PRICE';
  end if;
  if not exists (select 1 from public.sports where id = p_sport_id) then
    raise exception 'SPORT_NOT_FOUND';
  end if;

  v_day := p_start_date;
  while v_day <= p_end_date loop
    if p_weekdays is null or extract(isodow from v_day)::int = any (p_weekdays) then
      v_m := v_start;
      while v_m + p_duration_minutes <= v_end loop
        insert into public.slots (sport_id, date, start_time, end_time, price, status, booking_type, capacity)
        values (
          p_sport_id, v_day,
          time '00:00' + make_interval(mins => v_m),
          case when v_m + p_duration_minutes = 1440 then time '24:00'
               else time '00:00' + make_interval(mins => v_m + p_duration_minutes) end,
          v_price, p_status, p_booking_type, v_capacity
        )
        on conflict do nothing;  -- also covers the overlap (exclusion) constraint
        get diagnostics v_rows = row_count;
        if v_rows = 1 then v_created := v_created + 1; else v_skipped := v_skipped + 1; end if;
        v_m := v_m + p_duration_minutes;
      end loop;
    end if;
    v_day := v_day + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped);
end $$;

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  return jsonb_build_object(
    'total_bookings', (
      select count(*) from public.bookings
       where booking_status in ('pending_verification', 'confirmed', 'cancelled')
          or (booking_status = 'reserved' and reserved_until > now())),
    'confirmed_bookings', (
      select count(*) from public.bookings where booking_status = 'confirmed'),
    'pending_payments', (
      select count(*) from public.bookings where booking_status = 'pending_verification'),
    'available_slots', (
      select count(*) from public.slots sl
        join public.sports sp on sp.id = sl.sport_id and sp.is_active
       where sl.status = 'open'
         and (sl.date + sl.start_time) > public.app_local_now()
         and public.slot_spots_taken(sl.id) < sl.capacity),
    'total_revenue', (
      select coalesce(sum(amount), 0) from public.bookings
       where payment_status = 'verified' and booking_status = 'confirmed'),
    'revenue_upi', (
      select coalesce(sum(amount), 0) from public.bookings
       where payment_status = 'verified' and booking_status = 'confirmed'
         and coalesce(payment_method, 'upi') = 'upi'),
    'revenue_cash', (
      select coalesce(sum(amount), 0) from public.bookings
       where payment_status = 'verified' and booking_status = 'confirmed'
         and payment_method = 'cash')
  );
end $$;

-- ---------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------

revoke execute on function public.release_expired_reservations() from public, anon, authenticated;
revoke execute on function public.guard_slot_changes() from public, anon, authenticated;
revoke execute on function public.new_booking_reference() from public, anon, authenticated;
revoke execute on function public.slot_has_active_booking(uuid) from public, anon;
revoke execute on function public.slot_spots_taken(uuid, uuid) from public, anon;

grant execute on function public.get_available_dates(uuid, date, date)  to anon, authenticated;
grant execute on function public.get_slots(uuid, date)                  to anon, authenticated;
grant execute on function public.reserve_slot(uuid, text, text, int)    to anon, authenticated;
grant execute on function public.get_booking(text, uuid)                to anon, authenticated;
grant execute on function public.submit_payment(text, uuid)             to anon, authenticated;

revoke execute on function public.admin_verify_payment(uuid, text) from public, anon;
revoke execute on function public.admin_reject_payment(uuid, text) from public, anon;
revoke execute on function public.admin_cancel_booking(uuid, text) from public, anon;
revoke execute on function public.admin_add_booking(uuid, text, text, int, text, numeric, text) from public, anon;
revoke execute on function public.admin_create_slots(uuid, date, date, int[], time, time, int, numeric, text, text, int) from public, anon;
revoke execute on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_verify_payment(uuid, text) to authenticated;
grant execute on function public.admin_reject_payment(uuid, text) to authenticated;
grant execute on function public.admin_cancel_booking(uuid, text) to authenticated;
grant execute on function public.admin_add_booking(uuid, text, text, int, text, numeric, text) to authenticated;
grant execute on function public.admin_create_slots(uuid, date, date, int[], time, time, int, numeric, text, text, int) to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ---------------------------------------------------------------------
-- Slot triggers
-- ---------------------------------------------------------------------

create trigger slots_guard_update before update on public.slots
  for each row execute function public.guard_slot_changes();
create trigger slots_guard_delete before delete on public.slots
  for each row execute function public.guard_slot_changes();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.sports         enable row level security;
alter table public.slots          enable row level security;
alter table public.bookings       enable row level security;
alter table public.admin_settings enable row level security;
alter table public.admins         enable row level security;

-- Sports: everyone sees active sports; admins see and edit all.
create policy "Public can read active sports" on public.sports
  for select to anon, authenticated using (is_active or public.is_admin());
create policy "Admins insert sports" on public.sports
  for insert to authenticated with check (public.is_admin());
create policy "Admins update sports" on public.sports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Slots: customers read them only through get_slots / get_available_dates.
create policy "Admins read slots" on public.slots
  for select to authenticated using (public.is_admin());
create policy "Admins insert slots" on public.slots
  for insert to authenticated with check (public.is_admin());
create policy "Admins update slots" on public.slots
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete slots" on public.slots
  for delete to authenticated using (public.is_admin());

-- Bookings: customers go through RPCs only. Admins can read; status
-- changes go through the admin_* functions above.
create policy "Admins read bookings" on public.bookings
  for select to authenticated using (public.is_admin());

-- Settings: admins only (customers get payment details via get_booking).
create policy "Admins read settings" on public.admin_settings
  for select to authenticated using (public.is_admin());
create policy "Admins update settings" on public.admin_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Admins: a signed-in user can see whether they are an admin.
create policy "Users read own admin row" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Storage: public-read bucket for the UPI QR code, admin-only writes
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qr', 'payment-qr', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "Admins read QR files" on storage.objects
  for select to authenticated using (bucket_id = 'payment-qr' and public.is_admin());
create policy "Admins upload QR files" on storage.objects
  for insert to authenticated with check (bucket_id = 'payment-qr' and public.is_admin());
create policy "Admins update QR files" on storage.objects
  for update to authenticated using (bucket_id = 'payment-qr' and public.is_admin());
create policy "Admins delete QR files" on storage.objects
  for delete to authenticated using (bucket_id = 'payment-qr' and public.is_admin());

-- ---------------------------------------------------------------------
-- Realtime: the admin bookings table updates live
-- ---------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.bookings;
  end if;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- Seed: the three sports
-- ---------------------------------------------------------------------

insert into public.sports (name, slug, description, sort_order) values
  ('Football',   'football',   'Turf pitch for small-sided games.',        1),
  ('Badminton',  'badminton',  'Indoor court for singles and doubles.',    2),
  ('Pickleball', 'pickleball', 'Court for singles and doubles play.',      3);

-- ---------------------------------------------------------------------
-- Optional: tidy up expired holds every minute with pg_cron.
-- Not required – expired holds already stop blocking slots on their own.
-- Enable "pg_cron" under Database → Extensions, then run:
--
--   select cron.schedule('release-expired-reservations', '* * * * *',
--                        $$select public.release_expired_reservations()$$);
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- LAST STEP: make yourself an admin (after creating your user in
-- Authentication → Users). Replace the email and run:
--
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
-- ---------------------------------------------------------------------
