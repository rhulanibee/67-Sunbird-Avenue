import Link from "next/link";
import { Bird, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-800 text-gold-300 shadow-card">
        <Bird className="h-7 w-7" aria-hidden />
      </div>
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-600">404 — Page not found</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">This page has flown the coop</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        The page you&apos;re looking for doesn&apos;t exist, or you may not have permission to view it. Head back to your
        portal to carry on.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
      >
        <Compass className="h-4 w-4" aria-hidden />
        Go to my portal
      </Link>
    </div>
  );
}
