import { cn } from '../../lib/cn';

/**
 * Form field wrapper: label + control + error message (accessible).
 * @param {{label?: string, error?: string, hint?: string, required?: boolean, id?: string}} props
 */
export function Field({ label, error, hint, required, id, children, className }) {
  const errorId = error && id ? `${id}-error` : undefined;
  const hintId = hint && id ? `${id}-hint` : undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
          {required && (
            <span aria-hidden="true" className="ml-0.5 text-red-600">
              *
            </span>
          )}
        </label>
      )}
      {typeof children === 'function'
        ? children({
            'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
            'aria-invalid': error ? true : undefined,
          })
        : children}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const controlClass =
  'w-full rounded-md border border-line bg-white px-3 text-sm text-ink placeholder:text-slate-400 ' +
  'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-surface disabled:text-muted';

/** Text/textarea input styled consistently. */
export function Input({ className, invalid, ...props }) {
  return (
    <input
      className={cn(controlClass, 'h-11', invalid && 'border-red-500', className)}
      {...props}
    />
  );
}

export function Textarea({ className, invalid, ...props }) {
  return (
    <textarea
      className={cn(controlClass, 'py-2.5', invalid && 'border-red-500', className)}
      {...props}
    />
  );
}

export function Select({ className, invalid, children, ...props }) {
  return (
    <select className={cn(controlClass, 'h-11', invalid && 'border-red-500', className)} {...props}>
      {children}
    </select>
  );
}
