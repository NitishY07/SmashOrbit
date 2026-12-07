"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, Banknote, Check, ChevronLeft, ChevronRight, Eye, Plus, RefreshCw, Search, Smartphone, X } from "lucide-react";
import { AddBookingDialog } from "@/components/admin/add-booking-dialog";
import { Dialog } from "@/components/admin/dialog";
import { BookingBadge, PaymentBadge, effectiveStatus } from "@/components/admin/status-badge";
import { EmptyState, ErrorBanner, LoadingBlock, Spinner } from "@/components/ui";
import { friendlyError } from "@/lib/errors";
import { formatDate, formatDateTime, formatINR, formatMobile, formatSlot } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Booking, PaymentMethod, Sport } from "@/lib/types";

const PAGE_SIZE = 25;

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "pending_verification", label: "Verify payment" },
  { value: "reserved", label: "Awaiting payment" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "expired", label: "Expired" },
];

type Action = { type: "verify" | "reject" | "cancel" | "view"; booking: Booking } | null;

export function BookingsManager({ initialStatus }: { initialStatus: string }) {
  const [status, setStatus] = useState(STATUS_FILTERS.some((f) => f.value === initialStatus) ? initialStatus : "all");
  const [sportId, setSportId] = useState("");
  const [date, setDate] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const [sports, setSports] = useState<Pick<Sport, "id" | "name">[]>([]);
  const [rows, setRows] = useState<Booking[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [adding, setAdding] = useState(false);

  // Debounce the search box.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(0);
    }, 350);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    getBrowserClient()
      .from("sports")
      .select("id, name")
      .order("sort_order")
      .then(({ data }) => setSports((data ?? []) as Pick<Sport, "id" | "name">[]));
  }, []);

  const load = useCallback(
    async (silent = false) => {
      const supabase = getBrowserClient();
      if (!silent) setLoading(true);
      const nowIso = new Date().toISOString();
      let q = supabase
        .from("bookings")
        .select("*, sports(name)", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (status === "reserved") q = q.eq("booking_status", "reserved").gt("reserved_until", nowIso);
      else if (status === "expired")
        q = q.or(`booking_status.eq.expired,and(booking_status.eq.reserved,reserved_until.lte.${nowIso})`);
      else if (status !== "all") q = q.eq("booking_status", status);
      if (sportId) q = q.eq("sport_id", sportId);
      if (date) q = q.eq("slot_date", date);
      if (search) {
        const s = search.replace(/[^\p{L}\p{N}\s-]/gu, "");
        if (s) q = q.or(`booking_reference.ilike.%${s}%,customer_name.ilike.%${s}%,mobile_number.ilike.%${s}%`);
      }

      const { data, error, count } = await q;
      if (error) {
        setError(friendlyError(error, "We couldn't load bookings."));
      } else {
        setError(null);
        setRows(((data ?? []) as Booking[]).map((b) => ({ ...b, amount: Number(b.amount) })));
        setCount(count ?? 0);
      }
      setLoading(false);
    },
    [status, sportId, date, search, page],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Live updates: refresh when any booking changes.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const supabase = getBrowserClient();
    let timer: number | undefined;
    const channel = supabase
      .channel("admin-bookings")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => loadRef.current(true), 400);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <div className="mt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mist">Player paid at the venue? Add them here and they&rsquo;re confirmed straight away.</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={sports.length === 0}>
          <Plus className="h-4 w-4" aria-hidden /> Add booking
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="tab"
            aria-selected={status === f.value}
            onClick={() => {
              setStatus(f.value);
              setPage(0);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              status === f.value
                ? "border-gold bg-gold text-navy-950"
                : "border-navy-600 text-mist hover:border-mist/60 hover:text-chalk"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" aria-hidden />
          <input
            className="input pl-10"
            placeholder="Search booking ID, name or mobile"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search bookings"
          />
        </div>
        <select
          className="input sm:w-40"
          value={sportId}
          onChange={(e) => {
            setSportId(e.target.value);
            setPage(0);
          }}
          aria-label="Filter by sport"
        >
          <option value="">All sports</option>
          {sports.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          className="input sm:w-44"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setPage(0);
          }}
          aria-label="Filter by game date"
        />
        <button type="button" onClick={() => load()} className="btn btn-secondary" aria-label="Refresh">
          <RefreshCw className="h-4 w-4" />
          <span className="sm:hidden">Refresh</span>
        </button>
      </div>

      {toast && (
        <p role="status" className="mt-4 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
          {toast}
        </p>
      )}

      <div className="mt-5">
        {loading ? (
          <LoadingBlock label="Loading bookings…" />
        ) : error ? (
          <ErrorBanner message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <EmptyState title="No bookings match these filters">Try another status, sport or date.</EmptyState>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-navy-700 lg:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-navy-850 text-mist">
                  <tr>
                    {["Booking ID", "Customer", "Mobile", "Sport", "Date", "Time", "Players", "Amount", "Payment", "Booking", ""].map((h) => (
                      <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800 bg-navy-900">
                  {rows.map((b) => (
                    <tr key={b.id} className="align-middle">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{b.booking_reference}</td>
                      <td className="max-w-[10rem] truncate px-4 py-3" title={b.customer_name}>
                        {b.customer_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {b.mobile_number ? (
                          <a href={`tel:+91${b.mobile_number}`} className="hover:text-gold">
                            {formatMobile(b.mobile_number)}
                          </a>
                        ) : (
                          <span className="text-mist">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{b.sports?.name}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatDate(b.slot_date)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatSlot(b.start_time, b.end_time)}</td>
                      <td className="px-4 py-3 text-center">{b.exclusive ? <span className="text-mist">Court</span> : b.players}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatINR(b.amount)}</td>
                      <td className="px-4 py-3">
                        <PaymentBadge status={b.payment_status} method={b.payment_method} />
                      </td>
                      <td className="px-4 py-3">
                        <BookingBadge status={effectiveStatus(b)} />
                      </td>
                      <td className="px-4 py-3">
                        <RowActions booking={b} onAction={setAction} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="space-y-3 lg:hidden">
              {rows.map((b) => (
                <li key={b.id} className="panel p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{b.booking_reference}</p>
                      <p className="text-sm text-mist">
                        {b.customer_name}, {formatMobile(b.mobile_number)}
                      </p>
                    </div>
                    <span className="font-display text-2xl font-bold">{formatINR(b.amount)}</span>
                  </div>
                  <p className="mt-2 text-sm">
                    {b.sports?.name}, {formatDate(b.slot_date)}, {formatSlot(b.start_time, b.end_time)}
                    {!b.exclusive && `, ${b.players} player${b.players === 1 ? "" : "s"}`}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PaymentBadge status={b.payment_status} method={b.payment_method} />
                    <BookingBadge status={effectiveStatus(b)} />
                  </div>
                  <div className="mt-4">
                    <RowActions booking={b} onAction={setAction} />
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between text-sm text-mist">
              <p>
                {count} booking{count === 1 ? "" : "s"}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span>
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <AddBookingDialog
        open={adding}
        sports={sports}
        onClose={() => setAdding(false)}
        onDone={(msg) => {
          setAdding(false);
          setToast(msg);
          load(true);
        }}
      />

      <ActionDialog
        action={action}
        onClose={() => setAction(null)}
        onDone={(msg) => {
          setAction(null);
          setToast(msg);
          load(true);
        }}
        onSwitch={setAction}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function canVerify(b: Booking) {
  const s = effectiveStatus(b);
  return s === "reserved" || s === "pending_verification" || s === "expired";
}
function canReject(b: Booking) {
  const s = effectiveStatus(b);
  return s === "reserved" || s === "pending_verification" || s === "expired";
}
function canCancel(b: Booking) {
  return b.booking_status !== "cancelled" && effectiveStatus(b) !== "expired";
}

function RowActions({ booking, onAction }: { booking: Booking; onAction: (a: Action) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 lg:flex-nowrap lg:justify-end">
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAction({ type: "view", booking })}>
        <Eye className="h-3.5 w-3.5" aria-hidden /> View
      </button>
      {canVerify(booking) && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onAction({ type: "verify", booking })}>
          <Check className="h-3.5 w-3.5" aria-hidden /> Confirm payment
        </button>
      )}
      {canReject(booking) && (
        <button type="button" className="btn btn-danger btn-sm" onClick={() => onAction({ type: "reject", booking })}>
          <X className="h-3.5 w-3.5" aria-hidden /> Reject
        </button>
      )}
      {booking.booking_status === "confirmed" && canCancel(booking) && (
        <button type="button" className="btn btn-danger btn-sm" onClick={() => onAction({ type: "cancel", booking })}>
          <Ban className="h-3.5 w-3.5" aria-hidden /> Cancel
        </button>
      )}
    </div>
  );
}

function ActionDialog({
  action,
  onClose,
  onDone,
  onSwitch,
}: {
  action: Action;
  onClose: () => void;
  onDone: (message: string) => void;
  onSwitch: (a: Action) => void;
}) {
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNote("");
    setMethod("upi");
    setError(null);
    setBusy(false);
  }, [action]);

  if (!action) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>;
  const b = action.booking;

  async function run() {
    if (!action) return;
    setBusy(true);
    setError(null);
    const supabase = getBrowserClient();
    const call =
      action.type === "verify"
        ? supabase.rpc("admin_verify_payment", { p_booking_id: b.id, p_method: method })
        : action.type === "reject"
          ? supabase.rpc("admin_reject_payment", { p_booking_id: b.id, p_note: note || null })
          : supabase.rpc("admin_cancel_booking", { p_booking_id: b.id, p_note: note || null });
    const { error } = await call;
    if (error) {
      setError(friendlyError(error));
      setBusy(false);
      return;
    }
    onDone(
      action.type === "verify"
        ? `Payment confirmed (${method === "cash" ? "cash" : "UPI"}). ${b.booking_reference} is now confirmed.`
        : action.type === "reject"
          ? `Payment rejected. ${b.booking_reference} is cancelled and the slot is free again.`
          : `${b.booking_reference} cancelled. The slot is free again.`,
    );
  }

  if (action.type === "view") {
    const status = effectiveStatus(b);
    const rows: [string, React.ReactNode][] = [
      ["Booking ID", b.booking_reference],
      ["Customer", b.customer_name],
      [
        "Mobile",
        b.mobile_number ? (
          <a key="m" href={`tel:+91${b.mobile_number}`} className="text-gold hover:underline">
            {formatMobile(b.mobile_number)}
          </a>
        ) : (
          "—"
        ),
      ],
      ["Sport", b.sports?.name ?? "—"],
      ["Date", formatDate(b.slot_date, "long")],
      ["Time", formatSlot(b.start_time, b.end_time)],
      ["Players", b.exclusive ? "Whole court" : String(b.players)],
      ["Amount", formatINR(b.amount)],
      ["Payment", <PaymentBadge key="p" status={b.payment_status} method={b.payment_method} />],
      ["Booked by", b.source === "admin" ? "Admin (at the venue)" : "Customer, online"],
      ["Booking", <BookingBadge key="s" status={status} />],
      ["Booked at", formatDateTime(b.created_at)],
      ["Hold ends", b.booking_status === "reserved" ? formatDateTime(b.reserved_until) : "—"],
      ["Customer said paid", formatDateTime(b.payment_submitted_at)],
      ["Verified at", formatDateTime(b.verified_at)],
      ["Cancelled at", formatDateTime(b.cancelled_at)],
      ["Note", b.admin_note || "—"],
    ];
    return (
      <Dialog open onClose={onClose} title={`Booking ${b.booking_reference}`} wide>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-navy-800 pb-2 sm:block sm:border-0 sm:pb-0">
              <dt className="text-mist">{k}</dt>
              <dd className="text-right font-medium sm:mt-0.5 sm:text-left">{v}</dd>
            </div>
          ))}
        </dl>
        {b.slot_id === null && (
          <p className="mt-4 text-sm text-mist">The slot for this booking has since been deleted.</p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {canReject(b) && (
            <button type="button" className="btn btn-danger" onClick={() => onSwitch({ type: "reject", booking: b })}>
              Reject payment
            </button>
          )}
          {b.booking_status === "confirmed" && (
            <button type="button" className="btn btn-danger" onClick={() => onSwitch({ type: "cancel", booking: b })}>
              Cancel booking
            </button>
          )}
          {canVerify(b) && (
            <button type="button" className="btn btn-primary" onClick={() => onSwitch({ type: "verify", booking: b })}>
              Confirm payment
            </button>
          )}
        </div>
      </Dialog>
    );
  }

  const titles = { verify: "Confirm this payment?", reject: "Reject this payment?", cancel: "Cancel this booking?" };

  return (
    <Dialog open onClose={onClose} title={titles[action.type]}>
      <div className="rounded-xl bg-navy-850 p-4 text-sm">
        <p className="font-semibold">
          {b.booking_reference}, {b.customer_name}
        </p>
        <p className="mt-1 text-mist">
          {b.sports?.name}, {formatDate(b.slot_date)}, {formatSlot(b.start_time, b.end_time)}
        </p>
        <p className="mt-2 font-display text-3xl font-bold">{formatINR(b.amount)}</p>
        {!b.exclusive && <p className="text-mist">{b.players} player{b.players === 1 ? "" : "s"}</p>}
      </div>

      {action.type === "verify" && (
        <fieldset className="mt-4">
          <legend className="label">How was it paid?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["upi", "UPI", Smartphone],
                ["cash", "Cash at the venue", Banknote],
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
                  name="verify-method"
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
      )}
      {action.type === "verify" && (
        <p className="mt-4 text-sm text-mist">
          {method === "upi"
            ? `Check your UPI app or bank statement for a payment of ${formatINR(b.amount)} before confirming.`
            : `Confirm only once you have received ${formatINR(b.amount)} in cash.`}{" "}
          The customer will see the booking as confirmed.
          {effectiveStatus(b) === "expired" && " This hold had expired; it can only be confirmed if the slot is still free."}
        </p>
      )}
      {action.type === "reject" && (
        <p className="mt-4 text-sm text-mist">
          The booking will be cancelled and the slot released for others to book.
        </p>
      )}
      {action.type === "cancel" && (
        <p className="mt-4 text-sm text-mist">
          The slot will be released. Any refund has to be sent separately from your UPI app.
        </p>
      )}

      {action.type !== "verify" && (
        <div className="mt-4">
          <label htmlFor="admin-note" className="label">
            Note for the customer <span className="font-normal text-mist">(optional)</span>
          </label>
          <textarea
            id="admin-note"
            className="input min-h-[5rem]"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={action.type === "reject" ? "e.g. No payment received for this amount." : "e.g. Ground closed for maintenance."}
          />
        </div>
      )}

      {error && (
        <div className="mt-4">
          <ErrorBanner message={error} />
        </div>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Go back
        </button>
        <button
          type="button"
          className={`btn ${action.type === "verify" ? "btn-primary" : "btn-danger"}`}
          onClick={run}
          disabled={busy}
        >
          {busy && <Spinner />}
          {action.type === "verify" ? "Confirm payment" : action.type === "reject" ? "Reject payment" : "Cancel booking"}
        </button>
      </div>
    </Dialog>
  );
}
