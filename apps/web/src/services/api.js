import axios from 'axios';

/**
 * Single axios instance for the whole app.
 * Components never import axios directly — they use `services/*` wrappers
 * which are consumed by TanStack Query hooks.
 */
export const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  timeout: 20000,
  headers: { Accept: 'application/json' },
});

/** Reads a cookie value by name (the CSRF cookie is JS-readable by design). */
function readCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const CSRF_COOKIE = 'skm_csrf';
const MUTATING = new Set(['post', 'put', 'patch', 'delete']);

// Double-submit CSRF: echo the cookie into a header on state-changing calls.
api.interceptors.request.use((config) => {
  if (MUTATING.has((config.method ?? 'get').toLowerCase())) {
    const token = readCookie(CSRF_COOKIE);
    if (token) config.headers['X-CSRF-Token'] = token;
  }
  return config;
});

/** Extract the server envelope: { data } | { error: { code, message, details } }. */
function unwrap(response) {
  return response.data;
}

function toAppError(error) {
  const status = error.response?.status;
  const body = error.response?.data;
  if (body?.error) {
    const err = new Error(body.error.message || 'Terjadi kesalahan');
    err.code = body.error.code || 'UNKNOWN';
    err.status = status;
    err.details = body.error.details;
    return err;
  }
  if (error.request && !error.response) {
    const err = new Error('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    err.code = 'NETWORK_ERROR';
    err.status = 0;
    return err;
  }
  const err = new Error(error.message || 'Terjadi kesalahan');
  err.code = 'UNKNOWN';
  err.status = status;
  return err;
}

/** GET helper — resolves to `data` from the envelope. */
export async function getRequest(url, config) {
  try {
    const res = await api.get(url, config);
    return unwrap(res);
  } catch (error) {
    throw toAppError(error);
  }
}

/** POST helper. */
export async function postRequest(url, body, config) {
  try {
    const res = await api.post(url, body, config);
    return unwrap(res);
  } catch (error) {
    throw toAppError(error);
  }
}

/** PATCH helper. */
export async function patchRequest(url, body, config) {
  try {
    const res = await api.patch(url, body, config);
    return unwrap(res);
  } catch (error) {
    throw toAppError(error);
  }
}

/** DELETE helper. */
export async function deleteRequest(url, config) {
  try {
    const res = await api.delete(url, config);
    return unwrap(res);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Fetch that never throws on 4xx — used to silently probe session state. */
export async function probe(url) {
  try {
    const res = await api.get(url);
    return { ok: true, data: unwrap(res) };
  } catch {
    return { ok: false, data: null };
  }
}
