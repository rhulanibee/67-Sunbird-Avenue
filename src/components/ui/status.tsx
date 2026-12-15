import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Clock,
  Hammer,
  Hourglass,
  MessageSquareWarning,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import { Badge, type Tone } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { AccountStatus } from "@/lib/types";

/* Account status: PAID_UP / BALANCE_DUE / OVERDUE */

const ACCOUNT_STYLE: Record<AccountStatus, { tone: Tone; label: string; icon: typeof CheckCircle2 }> = {
  PAID_UP: { tone: "green", label: "Paid Up", icon: CheckCircle2 },
  BALANCE_DUE: { tone: "amber", label: "Balance Due", icon: AlertCircle },
  OVERDUE: { tone: "red", label: "Overdue", icon: AlertTriangle },
};

export function AccountStatusBadge({
  status,
  className,
  size = "md",
}: {
  status: AccountStatus;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const style = ACCOUNT_STYLE[status] ?? ACCOUNT_STYLE.BALANCE_DUE;
  const Icon = style.icon;
  return (
    <Badge
      tone={style.tone}
      className={cn(
        size === "lg" && "gap-2 px-3.5 py-2 text-sm",
        size === "sm" && "px-2 py-0.5 text-[11px]",
        className,
      )}
    >
      <Icon className={cn(size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5")} aria-hidden />
      {style.label}
    </Badge>
  );
}

/* Ticket status: OPEN / IN_PROGRESS / RESOLVED */

const TICKET_STATUS_STYLE: Record<string, { tone: Tone; label: string; icon: typeof CircleDot }> = {
  OPEN: { tone: "blue", label: "Open", icon: CircleDot },
  IN_PROGRESS: { tone: "amber", label: "In Progress", icon: Hourglass },
  RESOLVED: { tone: "green", label: "Resolved", icon: CheckCircle2 },
};

export function TicketStatusBadge({ status, className }: { status: string; className?: string }) {
  const style = TICKET_STATUS_STYLE[status] ?? TICKET_STATUS_STYLE.OPEN!;
  const Icon = style.icon;
  return (
    <Badge tone={style.tone} className={className}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {style.label}
    </Badge>
  );
}

/* Ticket priority */

const PRIORITY_STYLE: Record<string, { tone: Tone; label: string; icon: typeof CircleDot }> = {
  LOW: { tone: "neutral", label: "Low", icon: CircleDot },
  MEDIUM: { tone: "blue", label: "Medium", icon: Clock },
  HIGH: { tone: "amber", label: "High", icon: AlertTriangle },
  URGENT: { tone: "red", label: "Urgent", icon: ShieldAlert },
};

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const style = PRIORITY_STYLE[priority] ?? PRIORITY_STYLE.MEDIUM!;
  const Icon = style.icon;
  return (
    <Badge tone={style.tone} className={className}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {style.label}
    </Badge>
  );
}

/* Ticket type */

export function TicketTypeBadge({ type, className }: { type: string; className?: string }) {
  const isRepair = type === "REPAIR";
  const Icon = isRepair ? Wrench : MessageSquareWarning;
  return (
    <Badge tone={isRepair ? "brand" : "violet"} className={className}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {isRepair ? "Repair" : "Complaint"}
    </Badge>
  );
}

/* Ledger transaction type */

const LEDGER_STYLE: Record<string, { tone: Tone; label: string; icon: typeof CircleDot }> = {
  RENT_CHARGE: { tone: "brand", label: "Rent Charge", icon: Hammer },
  PAYMENT: { tone: "green", label: "Payment", icon: CheckCircle2 },
  LATE_FEE: { tone: "red", label: "Late Fee", icon: AlertTriangle },
  ADJUSTMENT: { tone: "violet", label: "Adjustment", icon: Clock },
};

export function LedgerTypeBadge({ type, className }: { type: string; className?: string }) {
  const style = LEDGER_STYLE[type] ?? LEDGER_STYLE.ADJUSTMENT!;
  const Icon = style.icon;
  return (
    <Badge tone={style.tone} className={className}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {style.label}
    </Badge>
  );
}

/* Email log status */

const EMAIL_STYLE: Record<string, { tone: Tone; label: string; icon: typeof CircleDot }> = {
  SENT: { tone: "green", label: "Sent", icon: CheckCircle2 },
  SIMULATED: { tone: "gold", label: "Simulated", icon: AlertCircle },
  FAILED: { tone: "red", label: "Failed", icon: XCircle },
};

export function EmailStatusBadge({ status, className }: { status: string; className?: string }) {
  const style = EMAIL_STYLE[status] ?? EMAIL_STYLE.SIMULATED!;
  const Icon = style.icon;
  return (
    <Badge tone={style.tone} className={className}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {style.label}
    </Badge>
  );
}

/* Unit occupancy */

export function UnitStatusBadge({ status, className }: { status: string; className?: string }) {
  const occupied = status === "OCCUPIED";
  return (
    <Badge tone={occupied ? "brand" : "neutral"} className={className}>
      <span
        className={cn("h-1.5 w-1.5 rounded-full", occupied ? "bg-brand-500" : "bg-slate-400")}
        aria-hidden
      />
      {occupied ? "Occupied" : "Vacant"}
    </Badge>
  );
}
