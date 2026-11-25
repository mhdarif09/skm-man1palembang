/**
 * Standard JSON envelope helpers.
 * Success: { data, meta? }   Error: { error: { code, message, details? } }
 */

export function ok(data, meta) {
  return meta === undefined ? { data } : { data, meta };
}

export function created(data, meta) {
  return ok(data, meta);
}

export function fail(code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return { error };
}

/** Pagination meta builder. */
export function pageMeta({ page, pageSize, total }) {
  return {
    page,
    pageSize,
    total,
    totalPages: pageSize > 0 ? Math.ceil(total / pageSize) : 0,
  };
}
