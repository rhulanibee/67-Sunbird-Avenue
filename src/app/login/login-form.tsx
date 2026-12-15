"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bird, Building2, ExternalLink, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, Sparkles, Wrench } from "lucide-react";
import { Button, Field, Input } from "@/components/ui/primitives";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { DEMO_CREDENTIALS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { LoginResponse } from "@/lib/types";

const DEMO_DETAILS: Record<string, { name: string; blurb: string; icon: typeof ShieldCheck }> = {
  "owner@example.com": {
    name: "Owner portal",
    blurb: "Arrears, billing, reminders & maintenance",
    icon: ShieldCheck,
  },
  "thandiwe.mokoena@example.com": {
    name: "Tenant portal",
    blurb: "Overdue account with statement & tickets",
    icon: Building2,
  },
};

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setBlockedUrl(null);
    setSubmitting(true);
    try {
      const result = await apiFetch<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: jsonBody({ email, password }),
      });

      // Confirm the browser actually stored and sends back the session cookie
      // (third-party storage restrictions inside embedded preview frames can
      // silently drop it, which would otherwise bounce us back to /login).
      let sessionOk = false;
      try {
        const me = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
        sessionOk = me.ok;
      } catch {
        sessionOk = false;
      }
      if (!sessionOk) {
        setBlockedUrl(window.location.origin + result.redirectTo);
        setError(
          "Signed in, but this browser blocked the session cookie — this usually happens inside an embedded preview frame. Open the app in its own tab to continue.",
        );
        setSubmitting(false);
        return;
      }

      const safeNext =
        nextPath && nextPath.startsWith(result.user.role === "OWNER" ? "/owner" : "/tenant") ? nextPath : null;
      router.replace(safeNext ?? result.redirectTo);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setBlockedUrl(null);
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-brand-950 lg:flex lg:flex-col lg:justify-between">
        <div className="bg-dot-grid absolute inset-0" aria-hidden />
        <div
          className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-gold-400/20 blur-3xl"
          aria-hidden
        />
        <div
          className="absolute -bottom-40 -left-24 h-[28rem] w-[28rem] rounded-full bg-brand-500/30 blur-3xl"
          aria-hidden
        />

        <div className="relative z-10 flex items-center gap-3 px-10 pt-10">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400 text-brand-950 shadow-lg">
            <Bird className="h-6 w-6" aria-hidden />
          </div>
          <div>
            <p className="font-display text-lg font-bold leading-tight text-white">Sunbird Property Management</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-300">67 Sunbird Avenue · Johannesburg</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl px-10 pb-4 pt-16">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1 text-xs font-semibold text-gold-300 ring-1 ring-white/10">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            One login · two portals
          </p>
          <h1 className="font-display text-4xl font-bold leading-[1.1] tracking-tight text-white xl:text-[2.75rem]">
            Rent, statements, repairs — everything in one calm place.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-brand-100/80">
            Tenants see exactly what they owe and can print a formal statement in one click. Owners see who is behind,
            record payments and send overdue reminders without leaving the dashboard.
          </p>

          <div className="mt-10 grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-white/6 p-4 ring-1 ring-white/10">
              <Building2 className="h-5 w-5 text-gold-300" aria-hidden />
              <p className="mt-2 text-sm font-semibold text-white">Tenant portal</p>
              <p className="mt-0.5 text-xs leading-relaxed text-brand-200/80">
                Live balance, printable statements & repair tickets
              </p>
            </div>
            <div className="rounded-2xl bg-white/6 p-4 ring-1 ring-white/10">
              <ShieldCheck className="h-5 w-5 text-gold-300" aria-hidden />
              <p className="mt-2 text-sm font-semibold text-white">Owner portal</p>
              <p className="mt-0.5 text-xs leading-relaxed text-brand-200/80">
                Arrears dashboard, ledger actions & reminder emails
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-6 px-10 pb-9 text-xs text-brand-300">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Role-based access
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Wrench className="h-4 w-4" aria-hidden /> Maintenance tracking
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-4 w-4" aria-hidden /> Encrypted sessions
          </span>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex flex-col justify-center bg-paper px-5 py-10 sm:px-10 lg:px-14">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-800 text-gold-300">
              <Bird className="h-6 w-6" aria-hidden />
            </div>
            <div>
              <p className="font-display text-lg font-bold leading-tight text-ink">Sunbird Property Management</p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">67 Sunbird Avenue</p>
            </div>
          </div>

          <h2 className="font-display text-3xl font-bold tracking-tight text-ink">Welcome back</h2>
          <p className="mt-2 text-[15px] text-slate-600">
            Sign in and we&apos;ll take you to the right portal automatically.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            <Field label="Email address" htmlFor="login-email" required>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden />
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="pl-10"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(error) || undefined}
                  required
                />
              </div>
            </Field>

            <Field label="Password" htmlFor="login-password" required>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" aria-hidden />
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="pl-10 pr-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(error) || undefined}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" aria-hidden /> : <Eye className="h-[18px] w-[18px]" aria-hidden />}
                </button>
              </div>
            </Field>

            {error ? (
              <div
                role="alert"
                className={cn(
                  "flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm font-medium ring-1",
                  blockedUrl
                    ? "bg-amber-50 text-amber-800 ring-amber-200"
                    : "bg-rose-50 text-rose-700 ring-rose-200",
                )}
              >
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1 space-y-2">
                  <span className="block">{error}</span>
                  {blockedUrl ? (
                    <a
                      href={blockedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[13px] font-semibold text-white shadow-sm transition hover:bg-amber-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      Open the app in its own tab
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
              {!submitting ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
            </Button>
          </form>

          <div className="mt-9 rounded-2xl bg-white p-4 shadow-card ring-1 ring-ink/6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Demo accounts — click to fill</p>
            <div className="mt-3 space-y-2">
              {DEMO_CREDENTIALS.map((cred) => {
                const detail = DEMO_DETAILS[cred.email] ?? { name: cred.role, blurb: "", icon: ShieldCheck };
                const Icon = detail.icon;
                return (
                  <button
                    key={cred.email}
                    type="button"
                    onClick={() => fillDemo(cred.email, cred.password)}
                    className="group flex w-full items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-left ring-1 ring-ink/6 transition hover:bg-brand-50 hover:ring-brand-200"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-ink/8 group-hover:bg-brand-700 group-hover:text-white">
                      <Icon className="h-4.5 w-4.5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-ink">{detail.name}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {cred.email} · {cred.password}
                      </span>
                    </span>
                    <span className="text-[11px] font-semibold text-brand-600 opacity-0 transition group-hover:opacity-100">
                      Use
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[11.5px] leading-relaxed text-slate-400">
              All demo tenants share the password <span className="font-mono font-semibold text-slate-500">Password123!</span>.
              See the README for the full seeded list.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
