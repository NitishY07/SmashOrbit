import type { Metadata } from "next";
import { LoginForm } from "@/components/admin/login-form";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false, follow: false } };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto max-w-sm px-5 pt-10">
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Admin sign in</h1>
        <p className="mt-2 text-mist">Manage slots, bookings and payments.</p>
        <LoginForm notAdmin={error === "not_admin"} />
      </main>
    </div>
  );
}
