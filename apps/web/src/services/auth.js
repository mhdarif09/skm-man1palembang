import { getRequest, postRequest } from './api';

/** Login — returns { user, csrfToken }. Sets session + CSRF cookies. */
export async function login(username, password) {
  const res = await postRequest('/auth/login', { username, password });
  return res.data; // { user, csrfToken }
}

/** Logout — clears session cookies server-side. */
export async function logout() {
  await postRequest('/auth/logout', {});
}

/** Current session — throws with code AUTH_REQUIRED when unauthenticated. */
export async function fetchMe() {
  const res = await getRequest('/auth/me');
  return res.data; // { user }
}

/** Change own password (requires session + CSRF header, added by interceptor). */
export async function changePassword(currentPassword, newPassword) {
  await postRequest('/auth/change-password', { currentPassword, newPassword });
}
