import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { SITE_NAME, TAGLINE } from "@/lib/config";

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Link href="/" className="flex items-center gap-2.5 rounded-lg">
        <BrandMark />
        <Wordmark />
      </Link>
      {children}
    </header>
  );
}

/** "SMASH ORBIT" styled like the logo. Falls back to plain text for other site names. */
export function Wordmark({ className = "text-lg" }: { className?: string }) {
  const [first, ...rest] = SITE_NAME.split(" ");
  return (
    <span className={`font-display font-extrabold uppercase italic tracking-wide ${className}`}>
      {first} {rest.length > 0 && <span className="text-gold">{rest.join(" ")}</span>}
    </span>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-5 pb-10 pt-16 text-sm text-mist sm:px-8">
      <div className="flex flex-col gap-2 border-t border-navy-800 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {new Date().getFullYear()} {SITE_NAME}. <span className="text-gold">{TAGLINE}</span>
        </p>
        <Link href="/admin" className="hover:text-chalk">
          Admin sign in
        </Link>
      </div>
    </footer>
  );
}
