import argon2 from 'argon2';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../utils/errors.js';
import { ok, pageMeta } from '../../utils/response.js';
import { logAudit, AUDIT } from '../../utils/audit.js';
import { requireAuth, requireRole } from '../auth/session.js';
import {
  createUserSchema,
  updateUserSchema,
  listUsersQuery,
  listAuditQuery,
  publicUser,
} from './schemas.js';

/**
 * Administration routes: user management + audit log listing.
 * Registered inside /api/v1.
 * @param {import('fastify').FastifyInstance} app
 */
export async function registerAdminRoutes(app) {
  // ── Users ────────────────────────────────────────────────────────────────

  app.get(
    '/admin/users',
    { schema: { tags: ['admin'], summary: 'List users' } },
    async (request) => {
      requireRole('ADMIN')(request);
      const q = listUsersQuery.parse(request.query ?? {});

      const where = {};
      if (q.search) {
        where.OR = [
          { username: { contains: q.search } },
          { fullName: { contains: q.search } },
          { email: { contains: q.search } },
        ];
      }
      if (q.role) where.role = { name: q.role };
      if (q.isActive !== undefined) where.isActive = q.isActive;

      const [total, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          include: { role: true },
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
      ]);

      return ok(rows.map(publicUser), pageMeta({ page: q.page, pageSize: q.pageSize, total }));
    },
  );

  app.post(
    '/admin/users',
    { schema: { tags: ['admin'], summary: 'Create user' } },
    async (request, reply) => {
      requireRole('ADMIN')(request);
      const parsed = createUserSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', parsed.error.issues);
      }
      const data = parsed.data;

      const existing = await prisma.user.findUnique({ where: { username: data.username } });
      if (existing) throw AppError.conflict('USERNAME_TAKEN', 'Username sudah digunakan');

      if (data.email) {
        const emailTaken = await prisma.user.findUnique({ where: { email: data.email } });
        if (emailTaken) throw AppError.conflict('EMAIL_TAKEN', 'Email sudah digunakan');
      }

      const role = await prisma.role.findUnique({ where: { name: data.role } });
      if (!role) throw AppError.badRequest('ROLE_UNKNOWN', 'Role tidak dikenal');

      const passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });
      const user = await prisma.user.create({
        data: {
          roleId: role.id,
          username: data.username,
          fullName: data.fullName,
          email: data.email ?? null,
          passwordHash,
          isActive: data.isActive,
        },
        include: { role: true },
      });

      await logAudit({
        action: AUDIT.USER_CREATE,
        userId: request.user.id,
        entityType: 'User',
        entityId: user.id,
        metadata: { username: user.username, role: data.role },
        request,
      });

      return reply.status(201).send(ok(publicUser(user)));
    },
  );

  app.patch(
    '/admin/users/:id',
    { schema: { tags: ['admin'], summary: 'Update user' } },
    async (request) => {
      requireRole('ADMIN')(request);
      const { id } = request.params;
      const parsed = updateUserSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.badRequest('VALIDATION_ERROR', 'Data tidak valid', parsed.error.issues);
      }
      const changes = parsed.data;

      const user = await prisma.user.findUnique({ where: { id }, include: { role: true } });
      if (!user) throw AppError.notFound('Pengguna tidak ditemukan');

      // Never allow deactivating or demoting your own account.
      if (
        user.id === request.user.id &&
        (changes.isActive === false || changes.role === 'VIEWER' || changes.role === 'SUPERVISOR')
      ) {
        throw AppError.badRequest(
          'SELF_LOCKOUT',
          'Tidak dapat menonaktifkan atau menurunkan role akun sendiri',
        );
      }

      const data = {};
      if (changes.fullName !== undefined) data.fullName = changes.fullName;
      if (changes.email !== undefined) data.email = changes.email;
      if (changes.isActive !== undefined) data.isActive = changes.isActive;
      if (changes.role !== undefined) {
        const role = await prisma.role.findUnique({ where: { name: changes.role } });
        if (!role) throw AppError.badRequest('ROLE_UNKNOWN', 'Role tidak dikenal');
        data.roleId = role.id;
      }
      if (changes.password !== undefined) {
        data.passwordHash = await argon2.hash(changes.password, { type: argon2.argon2id });
        // Resetting a password logs that user out of all sessions.
        data.sessionVersion = { increment: 1 };
      }

      const updated = await prisma.user.update({
        where: { id },
        data,
        include: { role: true },
      });

      await logAudit({
        action: AUDIT.USER_UPDATE,
        userId: request.user.id,
        entityType: 'User',
        entityId: user.id,
        metadata: {
          changed: Object.keys(data).filter((k) => k !== 'passwordHash'),
          passwordReset: changes.password !== undefined,
        },
        request,
      });

      return ok(publicUser(updated));
    },
  );

  // ── Audit logs ───────────────────────────────────────────────────────────

  app.get(
    '/admin/audit-logs',
    { schema: { tags: ['admin'], summary: 'List audit logs' } },
    async (request) => {
      requireAuth(request);
      requireRole('ADMIN', 'SUPERVISOR')(request);
      const q = listAuditQuery.parse(request.query ?? {});

      const where = {};
      if (q.action) where.action = q.action;
      if (q.entityType) where.entityType = q.entityType;
      if (q.userId) where.userId = q.userId;
      if (q.from || q.to) {
        where.createdAt = {};
        if (q.from) where.createdAt.gte = q.from;
        if (q.to) where.createdAt.lte = q.to;
      }

      const [total, rows] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where,
          include: { user: { select: { id: true, username: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
      ]);

      return ok(
        rows.map((r) => ({
          id: r.id,
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
          metadata: r.metadata,
          ip: r.ip,
          userAgent: r.userAgent,
          createdAt: r.createdAt,
          user: r.user,
        })),
        pageMeta({ page: q.page, pageSize: q.pageSize, total }),
      );
    },
  );
}
