"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Bird,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";
import { apiFetch } from "@/lib/client-api";
import { clearSessionToken } from "@/lib/session-client";
import type { SessionUser } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
  description?: string;
};

const OWNER_NAV: NavItem[] = [
  { href: "/owner/dashboard", label: "Dashboard", icon: LayoutDashboard, description: "Overview & arrears" },
  { href: "/owner/tenants", label: "Tenants & Billing", icon: Users, description: "Units, leases & ledger" },
  { href: "/owner/reminders", label: "Rent Reminders", icon: Mail, description: "Overdue email centre" },
  { href: "/owner/tickets", label: "Maintenance", icon: Wrench, description: "Repairs & complaints" },
];

const TENANT_NAV: NavItem[] = [
  { href: "/tenant/dashboard", label: "Dashboard", icon: LayoutDashboard, description: "Your account at a glance" },
  { href: "/tenant/statements", label: "Statements", icon: FileText, description: "Ledger & printable PDF" },
  { href: "/tenant/tickets", label: "Repairs & Complaints", icon: Wrench, description: "Log & track requests" },
];

type ShellContextValue = {
  user: SessionUser;
  badges: Record<string, number>;
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used within <PortalShell>");
  return ctx;
}

export function PortalShell({
  user,
  badges = {},
  children,
}: {
  user: SessionUser;
  badges?: Record<string, number>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isOwner = user.role === "OWNER";
  const nav = isOwner ? OWNER_NAV : TENANT_NAV;

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* clearing the cookie client-side is best-effort; redirect anyway */
    }
    clearSessionToken();
    router.replace("/login");
    router.refresh();
  }

  const activeItem = nav.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  const sidebar = (
    <div className="flex h-full flex-col bg-brand-950 text-brand-100">
      <div className="flex items-center gap-3 px-5 pb-6 pt-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-400 text-brand-950 shadow-sm">
          <Bird className="h-5.5 w-5.5" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="font-display text-[15px] font-bold leading-tight tracking-tight text-white">Sunbird</p>
          <p className="truncate text-[11px] font-medium uppercase tracking-[0.12em] text-brand-300">67 Sunbird Avenue</p>
        </div>
      </div>

      <div className="mx-5 mb-4 rounded-xl bg-white/5 px-3.5 py-3 ring-1 ring-white/8">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brand-300">
          {isOwner ? "Owner portal" : "Tenant portal"}
        </p>
        <p className="mt-1 truncate text-sm font-semibold text-white">{user.fullName}</p>
        <p className="truncate text-xs text-brand-300">{user.email}</p>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Main navigation">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const badge = badges[item.href] ?? 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                active
                  ? "bg-white text-brand-900 shadow-sm"
                  : "text-brand-100/85 hover:bg-white/8 hover:text-white",
              )}
            >
              <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-brand-700" : "text-brand-300 group-hover:text-white")} aria-hidden />
              <span className="flex-1 truncate">{item.label}</span>
              {badge > 0 ? (
                <span
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none",
                    active ? "bg-rose-100 text-rose-700" : "bg-gold-400 text-brand-950",
                  )}
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/8 p-3">
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-brand-100/85 transition hover:bg-white/8 hover:text-white disabled:opacity-60"
        >
          <LogOut className="h-[18px] w-[18px] text-brand-300" aria-hidden />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </div>
  );

  return (
    <ShellContext.Provider value={{ user, badges }}>
      <div className="flex min-h-dvh bg-paper">
        {/* Desktop sidebar */}
        <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>

        {/* Mobile drawer */}
        {mobileOpen ? (
          <div className="no-print fixed inset-0 z-50 lg:hidden">
            <div
              className="absolute inset-0 animate-fade-in bg-brand-950/50 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
              aria-hidden
            />
            <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-slide-up shadow-pop">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-5 z-10 rounded-lg p-1.5 text-brand-200 transition hover:bg-white/10 hover:text-white"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
              {sidebar}
            </aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
          {/* Top bar */}
          <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-ink/8 bg-paper/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 ring-1 ring-ink/10 transition hover:bg-white lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" aria-hidden />
            </button>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {isOwner ? "Owner Portal" : "Tenant Portal"}
              </p>
              <h1 className="truncate text-[15px] font-bold tracking-tight text-ink">
                {activeItem?.label ?? (isOwner ? "Dashboard" : "My Account")}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {isOwner ? (
                <Link
                  href="/owner/tickets"
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 ring-1 ring-ink/10 transition hover:bg-white"
                  aria-label="Open maintenance tickets"
                  title="Open maintenance tickets"
                >
                  <Bell className="h-[18px] w-[18px]" aria-hidden />
                  {(badges["/owner/tickets"] ?? 0) > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                      {(badges["/owner/tickets"] ?? 0) > 9 ? "9+" : badges["/owner/tickets"]}
                    </span>
                  ) : null}
                </Link>
              ) : null}
              <div className="flex items-center gap-2.5 rounded-lg bg-white py-1 pl-1 pr-3 ring-1 ring-ink/10">
                <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-700 text-xs font-bold text-white">
                  {initials(user.fullName)}
                </span>
                <div className="hidden min-w-0 sm:block">
                  <p className="max-w-36 truncate text-[13px] font-semibold leading-tight text-ink">{user.fullName}</p>
                  <p className="text-[11px] font-medium leading-tight text-slate-500">{isOwner ? "Owner" : "Tenant"}</p>
                </div>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
