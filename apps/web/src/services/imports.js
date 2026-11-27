import { getRequest, postRequest } from './api';
import { qs } from './admin';

// ── Admin: Excel import ─────────────────────────────────────────────────────

/** Dry-run preview: parse workbook, detect sheet, map questions, validate rows. */
export async function previewImport(file) {
  const form = new FormData();
  form.append('file', file);
  return postRequest('/admin/imports/preview', form);
}

/** Transactionally import the workbook → creates ImportBatch + Responses. */
export async function commitImport({ file, bootstrap = false }) {
  const form = new FormData();
  form.append('file', file);
  if (bootstrap) form.append('bootstrap', 'true');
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
