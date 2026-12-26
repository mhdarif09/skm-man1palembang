import { getRequest, postRequest } from './api';
import { qs } from './admin';

// ── Admin: Excel import ─────────────────────────────────────────────────────

/** Dry-run preview: parse workbook, detect sheet, map questions, validate rows. */
export async function previewImport(file) {
  const form = new FormData();
  form.append('file', file);
  return postRequest('/admin/imports/preview', form);
}

/**
 * Transactionally import the workbook → creates ImportBatch + Responses.
 * Optional `mappings` maps a normalized workbook header to an existing question id
 * (for columns whose wording changed between exports).
 */
export async function commitImport({ file, bootstrap = false, mappings = null }) {
  const form = new FormData();
  if (bootstrap) form.append('bootstrap', 'true');
  if (mappings && Object.keys(mappings).length > 0) {
    form.append('mappings', JSON.stringify(mappings));
  }
  form.append('file', file);
  return postRequest('/admin/imports/commit', form);
}

/** Rollback a batch: removes its responses, marks ROLLED_BACK. */
export async function rollbackImport(id) {
  return postRequest(`/admin/imports/${id}/rollback`, {});
}

/** Import batch history. */
export async function listImportBatches(params) {
  return getRequest(`/admin/imports${qs(params)}`);
}
