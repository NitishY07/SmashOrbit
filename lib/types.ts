export type Sport = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export type SlotAvailability = "available" | "booked" | "closed";

/** "court": one booking takes the slot. "per_player": a group game with a player limit. */
export type BookingType = "court" | "per_player";
export type PaymentMethod = "upi" | "cash";

/** A slot as customers see it (from the get_slots RPC). */
export type PublicSlot = {
  id: string;
  start_time: string;
  end_time: string;
  price: number;
  availability: SlotAvailability;
  booking_type: BookingType;
  capacity: number;
  spots_left: number;
};

export type AvailableDate = {
  slot_date: string;
  available_count: number;
  total_count: number;
};

export type BookingStatus = "reserved" | "pending_verification" | "confirmed" | "cancelled" | "expired";
export type PaymentStatus = "pending" | "submitted" | "verified" | "rejected";

/** Booking as returned to the customer by the get_booking RPC. */
export type PublicBooking = {
  booking_reference: string;
  customer_name: string;
  mobile_number: string | null;
  sport_name: string;
  sport_slug: string;
  slot_date: string;
  start_time: string;
  end_time: string;
  players: number;
  per_player: boolean;
  amount: number;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod | null;
  booking_status: BookingStatus;
  reserved_until: string | null;
  admin_note: string | null;
  created_at: string;
  server_now: string;
  payment: {
    upi_id: string | null;
    payee_name: string | null;
    qr_code_url: string | null;
    payment_instructions: string | null;
  };
};

export type Slot = {
  id: string;
  sport_id: string;
  date: string;
  start_time: string;
  end_time: string;
  price: number;
  status: "open" | "closed";
  booking_type: BookingType;
  capacity: number;
  created_at: string;
};

export type Booking = {
  id: string;
  booking_reference: string;
  customer_name: string;
  mobile_number: string | null;
  sport_id: string;
  slot_id: string | null;
  slot_date: string;
  start_time: string;
  end_time: string;
  players: number;
  exclusive: boolean;
  amount: number;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod | null;
  source: "online" | "admin";
  booking_status: BookingStatus;
  reserved_until: string | null;
  payment_submitted_at: string | null;
  verified_at: string | null;
  cancelled_at: string | null;
  admin_note: string | null;
  created_at: string;
  sports?: { name: string } | null;
};

export type AdminSettings = {
  id: number;
  upi_id: string | null;
  payee_name: string | null;
  qr_code_url: string | null;
  payment_instructions: string | null;
  default_slot_price: number;
  updated_at: string;
};

export type DashboardStats = {
  total_bookings: number;
  confirmed_bookings: number;
  pending_payments: number;
  available_slots: number;
  total_revenue: number;
  revenue_upi: number;
  revenue_cash: number;
};
