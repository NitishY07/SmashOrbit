import { SettingsForm } from "@/components/admin/settings-form";
import { ErrorBanner } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import type { AdminSettings } from "@/lib/types";

export default async function AdminSettingsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("admin_settings").select("*").eq("id", 1).maybeSingle();

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Payment settings</h1>
      <p className="mt-2 text-mist">Customers see these on the payment screen.</p>
      {error || !data ? (
        <div className="mt-6">
          <ErrorBanner message="We couldn't load the settings. Check that supabase/schema.sql has been run, then refresh." />
        </div>
      ) : (
        <SettingsForm initial={data as AdminSettings} />
      )}
    </div>
  );
}
