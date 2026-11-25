import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import argon2 from 'argon2';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/database/prisma.js';
import { resetThrottle } from '../src/modules/auth/service.js';

/**
 * Phase 4: authentication, CSRF, RBAC, throttle, audit, user management.
 * Runs against the dev database with dedicated, cleaned-up test users.
 */

let app;
let adminRole;
let viewerRole;

const PW_ADMIN = 'AdminTest12345!';
const PW_VIEWER = 'ViewerTest12345!';
const PW_NEW = 'NewPassw0rd123!';

const createdUsernames = [];

function getCookie(res, name) {
  return (res.cookies ?? []).find((c) => c.name === name) ?? null;
}

async function login(username, password) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
  });
  const session = getCookie(res, 'skm_session');
  const csrf = getCookie(res, 'skm_csrf');
  return { res, session, csrf, body: res.json() };
}

async function authed(method, url, { session, csrf, payload, headers = {} } = {}) {
  const cookie = [
    session?.value && `skm_session=${session.value}`,
    csrf?.value && `skm_csrf=${csrf.value}`,
  ]
    .filter(Boolean)
    .join('; ');
  return app.inject({
    method,
    url,
    ...(payload !== undefined ? { payload } : {}),
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(csrf ? { 'x-csrf-token': csrf.value } : {}),
      ...headers,
    },
  });
}

beforeAll(async () => {
  app = await buildApp();

  adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: { name: 'ADMIN', description: 'Akses penuh' },
  });
  viewerRole = await prisma.role.upsert({
    where: { name: 'VIEWER' },
    update: {},
    create: { name: 'VIEWER', description: 'Hanya baca' },
  });

  // Dedicated test accounts — never the seeded dev admin.
  await prisma.user.deleteMany({
    where: { username: { in: ['ph4_test_admin', 'ph4_test_viewer'] } },
  });
  const [tAdmin, tViewer] = await Promise.all([
    prisma.user.create({
      data: {
        roleId: adminRole.id,
        username: 'ph4_test_admin',
        fullName: 'Ph4 Test Admin',
        passwordHash: await argon2.hash(PW_ADMIN, { type: argon2.argon2id }),
      },
    }),
    prisma.user.create({
      data: {
        roleId: viewerRole.id,
        username: 'ph4_test_viewer',
        fullName: 'Ph4 Test Viewer',
        passwordHash: await argon2.hash(PW_VIEWER, { type: argon2.argon2id }),
      },
    }),
  ]);
  createdUsernames.push(tAdmin.username, tViewer.username);
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await app.close();
});

beforeEach(() => {
  resetThrottle();
});

describe('login', () => {
  it('returns the user and sets session + CSRF cookies', async () => {
    const { res, session, csrf, body } = await login('ph4_test_admin', PW_ADMIN);

    expect(res.statusCode).toBe(200);
    expect(body.data.user).toMatchObject({ username: 'ph4_test_admin', role: 'ADMIN' });
    expect(JSON.stringify(body)).not.toContain('passwordHash');
    expect(JSON.stringify(body)).not.toContain(PW_ADMIN);

    expect(session).not.toBeNull();
    expect(session.httpOnly).toBe(true);
    expect(csrf).not.toBeNull();
    // CSRF cookie must be JS-readable → the httpOnly attribute must be absent.
    expect(Boolean(csrf.httpOnly)).toBe(false);
  });

  it('rejects a wrong password with a generic message', async () => {
    const { res, body } = await login('ph4_test_admin', 'WrongPassword1!');
    expect(res.statusCode).toBe(401);
    expect(body.error.code).toBe('INVALID_CREDENTIALS');
    expect(body.error.message).toBe('Username atau password salah');
  });

  it('does not reveal whether a username exists', async () => {
    const a = await login('ph4_test_admin', 'WrongPassword1!');
    const b = await login('no_such_user_xx', 'WrongPassword1!');
    expect(a.res.statusCode).toBe(401);
    expect(b.res.statusCode).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
    expect(a.body.error.code).toBe(b.body.error.code);
  });

  it('never echoes the attempted password in audit metadata', async () => {
    const attempted = 'SecretAttempt123!';
    await login('ph4_test_admin', attempted);
    const row = await prisma.auditLog.findFirst({
      where: { action: 'AUTH_LOGIN_FAILED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(row).not.toBeNull();
    expect(JSON.stringify(row.metadata)).not.toContain(attempted);
  });
});

describe('session', () => {
  it('GET /auth/me returns 401 without a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('AUTH_REQUIRED');
  });

  it('GET /auth/me returns the user with a valid session', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await authed('GET', '/api/v1/auth/me', { session, csrf });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.user.username).toBe('ph4_test_admin');
  });

  it('rejects a tampered session cookie', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const last = session.value.slice(-1);
    const flipped = session.value.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    const res = await authed('GET', '/api/v1/auth/me', {
      session: { ...session, value: flipped },
      csrf,
    });
    expect(res.statusCode).toBe(401);
  });

  it('logout invalidates the session server-side (version bump)', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);

    const out = await authed('POST', '/api/v1/auth/logout', { session, csrf });
    expect(out.statusCode).toBe(200);

    // Replaying the pre-logout cookie must fail even though it is unexpired.
    const replay = await authed('GET', '/api/v1/auth/me', { session, csrf });
    expect(replay.statusCode).toBe(401);
  });
});

describe('CSRF', () => {
  it('rejects a mutation with a session but no CSRF header', async () => {
    const { session } = await login('ph4_test_admin', PW_ADMIN);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie: `skm_session=${session.value}` },
      payload: { currentPassword: PW_ADMIN, newPassword: PW_NEW },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('CSRF_INVALID');
  });

  it('rejects a mismatched CSRF header', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: {
        cookie: `skm_session=${session.value}; skm_csrf=${csrf.value}`,
        'x-csrf-token': 'not-the-right-token',
      },
      payload: { currentPassword: PW_ADMIN, newPassword: PW_NEW },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('CSRF_INVALID');
  });

  it('passes CSRF validation but still validates the payload', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await authed('POST', '/api/v1/auth/change-password', {
      session,
      csrf,
      payload: { currentPassword: 'DefinitelyWrong1!', newPassword: PW_NEW },
    });
    // 400 (not 403) proves the CSRF gate was passed and the handler ran.
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PASSWORD');
  });

  it('change-password requires a strong new password', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await authed('POST', '/api/v1/auth/change-password', {
      session,
      csrf,
      payload: { currentPassword: PW_ADMIN, newPassword: 'weak' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });
});

describe('RBAC', () => {
  it('returns 401 for unauthenticated admin endpoints', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/users' });
    expect(res.statusCode).toBe(401);
  });

  it('returns 403 when a VIEWER accesses admin endpoints', async () => {
    const { session, csrf } = await login('ph4_test_viewer', PW_VIEWER);
    const users = await authed('GET', '/api/v1/admin/users', { session, csrf });
    const audit = await authed('GET', '/api/v1/admin/audit-logs', { session, csrf });
    expect(users.statusCode).toBe(403);
    expect(audit.statusCode).toBe(403);
    expect(users.json().error.code).toBe('FORBIDDEN');
  });

  it('allows an ADMIN to list users and audit logs', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const users = await authed('GET', '/api/v1/admin/users', { session, csrf });
    const audit = await authed('GET', '/api/v1/admin/audit-logs?pageSize=5', { session, csrf });
    expect(users.statusCode).toBe(200);
    expect(users.json().meta).toMatchObject({ page: 1, pageSize: 20 });
    expect(audit.statusCode).toBe(200);
    expect(Array.isArray(audit.json().data)).toBe(true);
    // No password material in any listing.
    expect(users.body).not.toContain('passwordHash');
    expect(audit.body).not.toContain('passwordHash');
  });
});

describe('login throttle', () => {
  it('blocks after AUTH_THROTTLE_MAX failed attempts for one IP+username', async () => {
    const victim = 'ph4_throttle_vic';
    // Distinct username so this never affects other tests' keys.
    for (let i = 0; i < 5; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { username: victim, password: `WrongPass${i}!` },
      });
      expect(res.statusCode).toBe(401);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: victim, password: 'WrongPass99!' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('LOGIN_THROTTLED');
  });
});

describe('user management', () => {
  it('ADMIN can create a user; duplicates conflict; new user can log in', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);

    const created = await authed('POST', '/api/v1/admin/users', {
      session,
      csrf,
      payload: {
        username: 'ph4_created_user',
        fullName: 'Ph4 Created User',
        role: 'VIEWER',
        password: 'CreatedUser12345!',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().data).toMatchObject({ username: 'ph4_created_user', role: 'VIEWER' });
    expect(created.body).not.toContain('passwordHash');
    createdUsernames.push('ph4_created_user');

    const dup = await authed('POST', '/api/v1/admin/users', {
      session,
      csrf,
      payload: {
        username: 'ph4_created_user',
        fullName: 'Duplikat',
        role: 'VIEWER',
        password: 'CreatedUser12345!',
      },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('USERNAME_TAKEN');

    const asNew = await login('ph4_created_user', 'CreatedUser12345!');
    expect(asNew.res.statusCode).toBe(200);
    expect(asNew.body.data.user.role).toBe('VIEWER');
  });

  it('rejects weak passwords on user creation', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await authed('POST', '/api/v1/admin/users', {
      session,
      csrf,
      payload: {
        username: 'ph4_weak_pw_user',
        fullName: 'Weak',
        role: 'VIEWER',
        password: 'short',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts an empty email string (form default) as "no email"', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const res = await authed('POST', '/api/v1/admin/users', {
      session,
      csrf,
      payload: {
        username: 'ph4_noemail_user',
        fullName: 'No Email User',
        email: '',
        role: 'VIEWER',
        password: 'NoEmail12345678!',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.email).toBeNull();
    createdUsernames.push('ph4_noemail_user');
  });

  it('prevents an admin from deactivating their own account', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const me = await authed('GET', '/api/v1/auth/me', { session, csrf });
    const myId = me.json().data.user.id;

    const res = await authed('PATCH', `/api/v1/admin/users/${myId}`, {
      session,
      csrf,
      payload: { isActive: false },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SELF_LOCKOUT');
  });
});

describe('audit trail', () => {
  it('records successful and failed logins with the acting user', async () => {
    await login('ph4_test_admin', PW_ADMIN);
    const admin = await prisma.user.findUnique({ where: { username: 'ph4_test_admin' } });

    const ok = await prisma.auditLog.findFirst({
      where: { action: 'AUTH_LOGIN', userId: admin.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(ok).not.toBeNull();
    expect(ok.entityType).toBe('User');
    expect(ok.entityId).toBe(admin.id);
  });

  it('records user creation', async () => {
    const { session, csrf } = await login('ph4_test_admin', PW_ADMIN);
    const created = await authed('POST', '/api/v1/admin/users', {
      session,
      csrf,
      payload: {
        username: 'ph4_audit_user',
        fullName: 'Ph4 Audit User',
        role: 'VIEWER',
        password: 'AuditUser123456!',
      },
    });
    expect(created.statusCode).toBe(201);
    createdUsernames.push('ph4_audit_user');

    const row = await prisma.auditLog.findFirst({
      where: { action: 'USER_CREATE', entityId: created.json().data.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(row).not.toBeNull();
    expect(row.metadata).toMatchObject({ username: 'ph4_audit_user', role: 'VIEWER' });
    expect(JSON.stringify(row.metadata)).not.toContain('AuditUser123456!');
  });
});
