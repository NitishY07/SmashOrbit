import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-5 py-20 text-center">
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Page not found</h1>
        <p className="mt-3 text-mist">This page doesn&rsquo;t exist, or the sport isn&rsquo;t open for booking.</p>
        <Link href="/" className="btn btn-primary mt-8">
          Go to the home page
        </Link>
      </main>
    </div>
  );
}
