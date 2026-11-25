import { Button } from './Button';
import { cn } from '../../lib/cn';

/** Empty state — icon + message + optional action. */
export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 px-6 py-12 text-center',
        className,
      )}
    >
      {Icon && (
        <span className="mb-1 flex size-11 items-center justify-center rounded-full bg-surface text-muted">
          <Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Loading state — accessible spinner block. */
export function LoadingState({ label = 'Memuat data…', className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('flex flex-col items-center justify-center gap-2 px-6 py-12', className)}
    >
      <span
        aria-hidden="true"
        className="size-7 animate-spin rounded-full border-2 border-accent border-t-transparent"
      />
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

/** Error state with retry. */
export function ErrorState({ title = 'Terjadi kesalahan', description, onRetry, className }) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-2 px-6 py-12 text-center',
        className,
      )}
    >
      <h3 className="text-sm font-semibold text-red-700">{title}</h3>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {onRetry && (
        <div className="mt-2">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Coba lagi
          </Button>
        </div>
      )}
    </div>
  );
}
