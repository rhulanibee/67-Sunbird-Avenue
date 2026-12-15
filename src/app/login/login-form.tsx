"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bird, Building2, Check, Copy, ExternalLink, Eye, EyeOff, KeyRound, Loader2, Lock, Mail, ShieldCheck, Sparkles, Wrench } from "lucide-react";
import { Button, Field, Input } from "@/components/ui/primitives";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { DEMO_CREDENTIALS } from "@/lib/constants";
import { clearSessionToken, getSessionToken, installAuthFetchInterceptor, probeSession, setSessionToken } from "@/lib/session-client";
import { SESSION_QUERY_PARAM } from "@/lib/session-header";
import { cn } from "@/lib/utils";
import type { LoginResponse, MeResponse, Role } from "@/lib/types";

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

function homeForRole(role: Role): string {
  return role === "OWNER" ? "/owner/dashboard" : "/tenant/dashboard";
}

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const urlInputRef = useRef<HTMLInputElement>(null);

  // If this browser blocked the session cookie (embedded preview frames often
  // do) we keep the signed token in client storage. On a page reload we are
  // sent back to /login by the server — resume the session from the token,
  // re-negotiating which transport (cookie / headers / query) gets through.
  useEffect(() => {
    const token = getSessionToken();
    if (!token) return;
    installAuthFetchInterceptor();
    let cancelled = false;
    setResuming(true);
    (async () => {
      const found = await probeSession(token);
      if (cancelled) return;
      if (!found) {
        clearSessionToken();
        setResuming(false);
        return;
      }
      const dest =
        nextPath && nextPath.startsWith(found.user.role === "OWNER" ? "/owner" : "/tenant")
          ? nextPath
          : homeForRole(found.user.role);
      router.replace(dest);
      router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [nextPath, router]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setBlockedUrl(null);
    setCopied(false);
    setPopupBlocked(false);
    setSubmitting(true);
    try {
      const result = await apiFetch<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: jsonBody({ email, password }),
      });

      // The login API returns the signed JWT alongside setting the cookie.
      // Probe which transport this browser actually accepts (cookie in normal
      // tabs; request headers or a query parameter when preview proxies strip
      // cookies/headers) and remember it for every later request.
      let signedInUser: MeResponse["user"] | null = null;
      if (result.token) {
        setSessionToken(result.token);
        const found = await probeSession(result.token, result.user.id);
        signedInUser = found?.user ?? null;
      } else {
        try {
          const me = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
          if (me.ok) signedInUser = ((await me.json()) as MeResponse).user;
        } catch {
          signedInUser = null;
        }
      }

      if (!signedInUser) {
        clearSessionToken();
        // Carry the session token in the link so opening it in a normal tab
        // lands signed in (the new tab's page picks the token up from the URL).
        const target = result.token
          ? `${window.location.origin}${result.redirectTo}?${SESSION_QUERY_PARAM}=${encodeURIComponent(result.token)}`
          : window.location.origin + result.redirectTo;
        setBlockedUrl(target);
        setError(
          "Signed in, but this preview browser blocked every way of carrying your session. Open the app in its own tab, or copy the link below and paste it into a new browser tab.",
        );
        setSubmitting(false);
        return;
      }

      const role = signedInUser.role ?? result.user.role;
      const safeNext = nextPath && nextPath.startsWith(role === "OWNER" ? "/owner" : "/tenant") ? nextPath : null;
      router.replace(safeNext ?? result.redirectTo);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
      setSubmitting(false);
    }
  }

  async function copyBlockedUrl() {
    if (!blockedUrl) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(blockedUrl);
      ok = true;
    } catch {
      // Clipboard API is blocked in some iframes — fall back to selecting the
      // visible input so the user can copy with Ctrl/Cmd+C.
      const input = urlInputRef.current;
      if (input) {
        input.focus();
        input.select();
        try {
          ok = document.execCommand("copy");
        } catch {
          ok = false;
        }
      }
    }
    setCopied(ok);
  }

  function tryOpenPopup() {
    if (!blockedUrl) return;
    let win: Window | null = null;
    try {
      // Don't pass "noopener" as a feature: browsers then return null even when
      // the tab opened, and we couldn't tell a popup block from success.
      win = window.open(blockedUrl, "_blank");
      if (win) win.opener = null;
    } catch {
      win = null;
    }
    setPopupBlocked(!win);
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setBlockedUrl(null);
    setCopied(false);
    setPopupBlocked(false);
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

          {resuming ? (
            <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-4 text-sm font-medium text-slate-600 shadow-card ring-1 ring-ink/6">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden />
              Restoring your session…
            </div>
          ) : (
            <>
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
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={tryOpenPopup}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[13px] font-semibold text-white shadow-sm transition hover:bg-amber-700"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                          Open the app in its own tab
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyBlockedUrl()}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-amber-800 ring-1 ring-amber-300 transition hover:bg-amber-100"
                        >
                          {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                          {copied ? "Link copied" : "Copy link"}
                        </button>
                      </div>
                      <input
                        ref={urlInputRef}
                        readOnly
                        value={blockedUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label="App link to open in a new tab"
                        className="w-full rounded-lg border-0 bg-amber-100/70 px-2.5 py-2 font-mono text-[11.5px] text-amber-900 ring-1 ring-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <p className="text-[11.5px] leading-relaxed text-amber-800/90">
                        {popupBlocked
                          ? "This preview frame doesn't allow opening new tabs. Copy the link above (or select it) and paste it into a new browser tab."
                          : "Or select the link above and paste it into a new browser tab."}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
              {!submitting ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
            </Button>
          </form>
            </>
          )}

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
