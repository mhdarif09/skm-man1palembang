import crypto from 'node:crypto';
import { env, isProduction } from '../config/index.js';

export const CSRF_COOKIE_NAME = 'skm_csrf';

/**
 * Session payload is stored in a signed (HMAC) cookie:
 *   base64url({ uid, iat, exp, v }) + "." + signature
 * `v` mirrors User.sessionVersion — bumping it on the server invalidates every
 * previously issued cookie (logout, password change).
 * No personal data inside; the signature prevents tampering.
 */

export function createSessionValue(userId, sessionVersion = 0) {
  const iat = Date.now();
  const payload = {
    uid: userId,
    v: sessionVersion,
    iat,
    exp: iat + env.SESSION_TTL_HOURS * 3600 * 1000,
  };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

/** @returns {{uid:string,v:number,iat:number,exp:number}|null} */
export function parseSessionValue(value) {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return null;
    if (typeof parsed.iat !== 'number') return null;
    if (typeof parsed.v !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function newCsrfToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/** Constant-time string comparison for CSRF tokens. */
export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: env.SESSION_TTL_HOURS * 3600,
    signed: true,
  };
}

/** CSRF cookie must be readable by JS (double-submit pattern). */
export function csrfCookieOptions() {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: env.SESSION_TTL_HOURS * 3600,
  };
}
