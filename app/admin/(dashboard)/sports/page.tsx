import { SportsManager } from "@/components/admin/sports-manager";
import { ErrorBanner } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import type { Sport } from "@/lib/types";

export default async function AdminSportsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sports").select("*").order("sort_order");

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Sports</h1>
      <p className="mt-2 text-mist">Disabled sports disappear from the booking site. Existing bookings are kept.</p>
      {error ? (
        <div className="mt-6">
          <ErrorBanner message="We couldn't load the sports. Refresh the page to try again." />
        </div>
      ) : (
        <SportsManager initial={(data ?? []) as Sport[]} />
      )}
    </div>
  );
}
