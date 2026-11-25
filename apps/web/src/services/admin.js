import { getRequest, postRequest, patchRequest } from './api';

/** Build a query string from an object, skipping empty values. */
export function qs(params = {}) {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== '',
  );
  if (entries.length === 0) return '';
  return `?${new URLSearchParams(entries).toString()}`;
}

// ── Users ──────────────────────────────────────────────────────────────────

export async function listUsers(params) {
  return getRequest(`/admin/users${qs(params)}`); // { data, meta }
}

export async function createUser(payload) {
  return postRequest('/admin/users', payload);
}

export async function updateUser(id, payload) {
  return patchRequest(`/admin/users/${id}`, payload);
}

// ── Audit ──────────────────────────────────────────────────────────────────

export async function listAuditLogs(params) {
  return getRequest(`/admin/audit-logs${qs(params)}`); // { data, meta }
}
