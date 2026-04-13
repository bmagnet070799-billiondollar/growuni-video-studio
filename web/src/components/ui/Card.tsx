import { cn } from "@/lib/utils";

// ── Card container ─────────────────────────────────────────────────────────────

interface CardProps {
  children: React.ReactNode;
  className?: string;
  /** Adds a subtle hover effect — good for clickable cards. */
  hoverable?: boolean;
  onClick?: () => void;
}

export function Card({ children, className, hoverable, onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "rounded-xl border border-surface-border bg-surface p-5",
        hoverable &&
          "cursor-pointer transition-colors hover:border-accent/30 hover:bg-surface-elevated",
        onClick && "cursor-pointer",
        className
      )}
    >
      {children}
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────

interface StatCardProps {
  title: string;
  value: string | number;
  sub?: string;
  icon?: React.ReactNode;
  trend?: { value: number; label: string };
  accent?: boolean;
  className?: string;
}

export function StatCard({
  title,
  value,
  sub,
  icon,
  trend,
  accent,
  className,
}: StatCardProps) {
  const trendUp = trend && trend.value >= 0;

  return (
    <Card
      className={cn(
        "flex flex-col gap-3",
        accent && "border-accent/30 bg-accent/5",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <p className="text-sm text-muted">{title}</p>
        {icon && (
          <div
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg",
              accent ? "bg-accent/20 text-accent" : "bg-surface-elevated text-muted"
            )}
          >
            {icon}
          </div>
        )}
      </div>

      <div>
        <p
          className={cn(
            "text-3xl font-bold tracking-tight",
            accent ? "text-accent" : "text-foreground"
          )}
        >
          {value}
        </p>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>

      {trend && (
        <p
          className={cn(
            "text-xs font-medium",
            trendUp ? "text-success" : "text-error"
          )}
        >
          {trendUp ? "↑" : "↓"} {Math.abs(trend.value)}% {trend.label}
        </p>
      )}
    </Card>
  );
}

// ── Section header ────────────────────────────────────────────────────────────

interface SectionProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function Section({ title, description, action, className }: SectionProps) {
  return (
    <div className={cn("flex items-start justify-between", className)}>
      <div>
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && (
          <p className="mt-0.5 text-sm text-muted">{description}</p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-border",
        "py-16 px-6 text-center",
        className
      )}
    >
      {icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-elevated text-muted">
          {icon}
        </div>
      )}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && (
        <p className="mt-1 max-w-xs text-xs text-muted">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
