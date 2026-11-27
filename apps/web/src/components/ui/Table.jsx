import { cn } from '../../lib/cn';

/**
 * Table primitives — consistent, responsive (horizontal scroll on small screens).
 * Usage: <Table><thead><TR>…</TR></thead><tbody><TR>…</TR></tbody></Table>
 */
export function Table({ className, children }) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)}>{children}</table>
    </div>
  );
}

export function TH({ className, children, ...props }) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-line bg-surface px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-muted',
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function TD({ className, children, ...props }) {
  return (
    <td className={cn('border-b border-line px-4 py-3 align-top text-ink', className)} {...props}>
      {children}
    </td>
  );
}

export function TR({ className, children, ...props }) {
  return (
    <tr className={cn('hover:bg-surface/70', className)} {...props}>
      {children}
    </tr>
  );
}
