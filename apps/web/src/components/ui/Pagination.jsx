import { Button } from './Button';

/**
 * Pagination footer — reads `meta` from the standard page envelope.
 * @param {{meta?: {page:number,pageSize:number,total:number,totalPages:number}, onPageChange:(page:number)=>void, disabled?:boolean}} props
 */
export function Pagination({ meta, onPageChange, disabled = false }) {
  if (!meta || meta.totalPages <= 1) return null;
  const { page, totalPages, total } = meta;

  return (
    <nav
      aria-label="Navigasi halaman"
      className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-muted">
        Halaman {page} dari {totalPages} · {total} data
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="flex-1 sm:flex-none"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="flex-1 sm:flex-none"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </nav>
  );
}
