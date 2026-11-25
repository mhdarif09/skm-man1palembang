/** Indonesian locale formatters (single source of truth for display). */

const dateTimeFmt = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const dateFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' });

const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric' });

const numberFmt = new Intl.NumberFormat('id-ID');

/** @param {string|Date|number} value */
export function formatDateTime(value) {
  if (!value) return '—';
  return dateTimeFmt.format(new Date(value));
}

/** @param {string|Date|number} value */
export function formatDate(value) {
  if (!value) return '—';
  return dateFmt.format(new Date(value));
}

/** @param {string|Date|number} value */
export function formatMonth(value) {
  if (!value) return '—';
  return monthFmt.format(new Date(value));
}

/** @param {number} value */
export function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return numberFmt.format(value);
}

/** @param {number} value @param {number} [digits] */
export function formatPercent(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

/** @param {number} value */
export function formatScore(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(digits);
}
