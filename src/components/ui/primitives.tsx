import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import type { TransactionStatus } from "@/lib/constants";
import { TRANSACTION_STATUS_LABELS } from "@/lib/constants";

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "dark";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100";
  const variants: Record<string, string> = {
    primary: "bg-brand text-white shadow-[0_8px_18px_-10px_rgba(4,120,87,0.8)] hover:bg-brand-dark",
    secondary: "bg-brand-mist text-brand-dark hover:bg-[#d9f0e4]",
    outline: "border border-line bg-white text-ink hover:border-[#c8d6cd] hover:bg-[#f8faf8]",
    ghost: "text-ink-soft hover:bg-[#eef3ef] hover:text-ink",
    danger: "bg-rose-600 text-white hover:bg-rose-700",
    dark: "bg-brand-deep text-white hover:bg-[#032a1f]",
  };
  const sizes: Record<string, string> = {
    sm: "h-8.5 px-3 text-xs",
    md: "h-10 px-4 text-sm",
    lg: "h-11 px-5 text-[0.95rem]",
    icon: "h-9.5 w-9.5",
  };
  return (
    <button
      type={type}
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-2xl border border-line bg-white shadow-card transition-shadow duration-200", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <label
          htmlFor={htmlFor}
          className="block text-[0.78rem] font-semibold tracking-wide text-ink-soft"
        >
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs font-medium text-rose-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-ink-mute">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn("input-base", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn("input-base appearance-none bg-[right_0.7rem_center] pr-9", className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn("input-base min-h-24 resize-y", className)} {...props} />;
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "brand" | "amber" | "rose" | "sky" | "dark";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-[#f1f4f2] text-ink-soft border-transparent",
    brand: "bg-brand-mist text-brand-dark border-[#c9ecdc]",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    sky: "bg-sky-50 text-sky-700 border-sky-200",
    dark: "bg-[#083528] text-brand-mist border-[#0d4a38]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-semibold",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: TransactionStatus }) {
  const tone =
    status === "completed"
      ? "brand"
      : status === "pending"
        ? "amber"
        : status === "partially_paid"
          ? "sky"
          : "rose";
  return <Badge tone={tone}>{TRANSACTION_STATUS_LABELS[status]}</Badge>;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  variant = "light",
  compact = false,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  variant?: "light" | "dark" | "brand" | "amber";
  compact?: boolean;
  className?: string;
}) {
  const dark = variant === "dark" || variant === "brand";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border p-4 sm:p-5",
        variant === "light" && "border-line bg-white shadow-card",
        variant === "brand" && "border-[#0b4b38] bg-gradient-to-br from-[#08402F] via-[#063528] to-[#042219] text-white",
        variant === "dark" && "border-[#0b3a2c] bg-[#06251c] text-white",
        variant === "amber" && "border-amber-200 bg-amber-50/80",
        className
      )}
    >
      {icon ? (
        <span
          className={cn(
            "absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl sm:right-5 sm:top-5",
            dark ? "bg-white/10 text-emerald-100" : "bg-brand-mist text-brand-dark"
          )}
        >
          {icon}
        </span>
      ) : null}
      <p
        className={cn(
          "pr-10 text-[0.7rem] font-semibold uppercase tracking-[0.1em]",
          dark ? "text-emerald-100/75" : "text-ink-mute"
        )}
      >
        {label}
      </p>
      <div
        className={cn(
          "nums mt-1.5 whitespace-nowrap font-bold leading-snug tracking-tight",
          compact ? "text-[0.95rem] sm:text-[1.05rem]" : "text-[1.05rem] sm:text-[1.2rem]"
        )}
      >
        {value}
      </div>
      {hint ? (
        <p className={cn("mt-1 text-xs", dark ? "text-emerald-50/60" : "text-ink-mute")}>{hint}</p>
      ) : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  backHref,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {backHref ? (
          <Link
            href={backHref}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-brand-dark"
          >
            <ArrowLeft size={14} /> Back
          </Link>
        ) : null}
        {eyebrow ? (
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
        ) : null}
        <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-ink-soft">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? (
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-mist text-brand-dark">
          {icon}
        </span>
      ) : null}
      <p className="text-sm font-bold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-mute">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-deep text-xs font-bold text-emerald-100",
        className
      )}
    >
      {letters || "NX"}
    </span>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-3", className)}>
      <div>
        <h2 className="text-sm font-bold tracking-tight text-ink sm:text-[0.95rem]">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-ink-mute">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Delta({ value, className }: { value: number; className?: string }) {
  if (value === 0) return <span className={cn("text-xs font-semibold text-ink-mute", className)}>0%</span>;
  const positive = value > 0;
  return (
    <span className={cn("text-xs font-semibold", positive ? "text-emerald-600" : "text-rose-600", className)}>
      {positive ? "▲" : "▼"} {Math.abs(value).toFixed(1)}%
    </span>
  );
}
