"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, ExternalLink, LayoutDashboard, LogOut, ReceiptText, Settings, Trophy } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Wordmark } from "@/components/site-header";
import { getBrowserClient } from "@/lib/supabase/client";

const LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/bookings", label: "Bookings", icon: ReceiptText },
  { href: "/admin/slots", label: "Slots", icon: CalendarClock },
  { href: "/admin/sports", label: "Sports", icon: Trophy },
  { href: "/admin/settings", label: "Payment settings", icon: Settings },
];

export function AdminNav({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await getBrowserClient().auth.signOut();
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <aside className="border-b border-navy-800 bg-navy-900/90 backdrop-blur lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between px-5 py-4 lg:block lg:px-6 lg:py-6">
        <Link href="/admin" className="flex items-center gap-2.5">
          <BrandMark className="h-8 w-8" />
          <span className="leading-tight">
            <Wordmark className="text-base" />
            <span className="block text-xs font-semibold text-mist">Admin</span>
          </span>
        </Link>
        <button type="button" onClick={signOut} className="btn btn-secondary btn-sm lg:hidden">
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>

      <nav aria-label="Admin" className="overflow-x-auto px-3 pb-3 lg:px-3">
        <ul className="flex gap-1 lg:flex-col">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    active ? "bg-gold/10 text-gold" : "text-mist hover:bg-navy-850 hover:text-chalk"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="hidden px-6 lg:absolute lg:bottom-6 lg:block lg:w-64">
        <Link href="/" target="_blank" className="mb-4 flex items-center gap-2 text-sm text-mist hover:text-chalk">
          <ExternalLink className="h-4 w-4" aria-hidden /> View booking site
        </Link>
        <p className="truncate text-xs text-mist" title={email}>
          {email}
        </p>
        <button type="button" onClick={signOut} className="btn btn-secondary btn-sm mt-3 w-full">
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </aside>
  );
}
