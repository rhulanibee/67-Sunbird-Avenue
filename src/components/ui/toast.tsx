"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info" | "warning";

type ToastItem = {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
  leaving?: boolean;
};

type ToastOptions = { description?: string; duration?: number };

type ToastContextValue = {
  toast: {
    success: (title: string, opts?: ToastOptions) => void;
    error: (title: string, opts?: ToastOptions) => void;
    info: (title: string, opts?: ToastOptions) => void;
    warning: (title: string, opts?: ToastOptions) => void;
  };
};

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<ToastVariant, { icon: typeof CheckCircle2; ring: string; iconColor: string; bar: string }> = {
  success: { icon: CheckCircle2, ring: "ring-emerald-500/25", iconColor: "text-emerald-600", bar: "bg-emerald-500" },
  error: { icon: XCircle, ring: "ring-rose-500/25", iconColor: "text-rose-600", bar: "bg-rose-500" },
  warning: { icon: AlertTriangle, ring: "ring-amber-500/30", iconColor: "text-amber-600", bar: "bg-amber-500" },
  info: { icon: Info, ring: "ring-brand-500/25", iconColor: "text-brand-600", bar: "bg-brand-500" },
};

let toastCounter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    const existing = timers.current.get(id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      setToasts((items) => items.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 180);
    timers.current.set(id, timer);
  }, []);

  const push = useCallback(
    (variant: ToastVariant, title: string, opts?: ToastOptions) => {
      const id = ++toastCounter;
      setToasts((items) => [...items.slice(-4), { id, title, description: opts?.description, variant }]);
      const duration = opts?.duration ?? (variant === "error" ? 6500 : 4500);
      if (duration > 0) {
        const timer = setTimeout(() => dismiss(id), duration);
        timers.current.set(id, timer);
      }
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast: {
        success: (title, opts) => push("success", title, opts),
        error: (title, opts) => push("error", title, opts),
        info: (title, opts) => push("info", title, opts),
        warning: (title, opts) => push("warning", title, opts),
      },
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 px-4 pb-4 sm:items-end sm:px-6 sm:pb-6"
      >
        {toasts.map((t) => {
          const style = VARIANT_STYLES[t.variant];
          const Icon = style.icon;
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                "pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl bg-white px-4 py-3.5 shadow-pop ring-1",
                style.ring,
                t.leaving ? "translate-y-2 opacity-0 transition-all duration-150" : "animate-toast-in",
              )}
            >
              <span className={cn("absolute inset-y-0 left-0 w-1", style.bar)} aria-hidden />
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", style.iconColor)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{t.title}</p>
                {t.description ? <p className="mt-0.5 text-[13px] leading-snug text-slate-600">{t.description}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="-mr-1 -mt-1 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue["toast"] {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx.toast;
}
