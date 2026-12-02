import { SlotsManager } from "@/components/admin/slots-manager";
import { ErrorBanner } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import type { Sport } from "@/lib/types";

export default async function AdminSlotsPage() {
  const supabase = await createClient();
  const [sportsRes, settingsRes] = await Promise.all([
    supabase.from("sports").select("id, name, is_active").order("sort_order"),
    supabase.from("admin_settings").select("default_slot_price").eq("id", 1).maybeSingle(),
  ]);

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Slots</h1>
      <p className="mt-2 text-mist">Add times, set prices and open or close slots. Changes show on the booking site straight away.</p>
      {sportsRes.error ? (
        <div className="mt-6">
          <ErrorBanner message="We couldn't load the sports. Refresh the page to try again." />
        </div>
      ) : (
        <SlotsManager
          sports={(sportsRes.data ?? []) as Pick<Sport, "id" | "name" | "is_active">[]}
          defaultPrice={Number(settingsRes.data?.default_slot_price ?? 500)}
        />
      )}
    </div>
  );
}
