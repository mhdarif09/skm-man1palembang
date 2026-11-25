import { cn } from '../../lib/cn';

/**
 * Key metric tile for dashboards — number + label + optional delta.
 * Deliberately flat (no floating card stacks).
 */
export function StatCard({ label, value, hint, tone = 'default', className }) {
  return (
    <div className={cn('rounded-lg border border-line bg-white px-5 py-4 shadow-card', className)}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p
        className={cn(
          'mt-1.5 text-2xl font-semibold tabular-nums',
          tone === 'success' ? 'text-accent' : tone === 'warning' ? 'text-amber-700' : 'text-ink',
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
