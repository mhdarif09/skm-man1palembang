import { cn } from '../../lib/cn';

/** Surface container — restrained, single subtle border, no heavy shadows. */
export function Card({ className, children, ...props }) {
  return (
    <div className={cn('rounded-lg border border-line bg-white shadow-card', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ title, description, actions, className }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="break-words text-base font-semibold text-ink">{title}</h2>
        {description && (
          <p className="mt-0.5 break-words text-sm text-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, children }) {
  return <div className={cn('px-4 py-4 sm:px-5', className)}>{children}</div>;
}
