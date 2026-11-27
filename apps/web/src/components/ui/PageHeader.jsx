import { cn } from '../../lib/cn';

/** Standard page header: title + description + right-side actions. */
export function PageHeader({ title, description, actions, className }) {
  return (
    <header
      className={cn(
        'mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4',
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="break-words text-xl font-semibold text-ink">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl break-words text-sm text-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
