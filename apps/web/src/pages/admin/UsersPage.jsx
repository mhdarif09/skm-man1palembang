import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, Users as UsersIcon } from 'lucide-react';
import { listUsers, createUser, updateUser } from '../../services/admin';
import { useSession } from '../../hooks/useSession';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input, Select } from '../../components/ui/Field';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

const ROLES = [
  { value: 'ADMIN', label: 'Administrator' },
  { value: 'SUPERVISOR', label: 'Supervisor' },
  { value: 'VIEWER', label: 'Viewer' },
];

const passwordRules = z
  .string()
  .min(12, 'Password minimal 12 karakter')
  .max(200)
  .regex(/[a-z]/, 'Harus memuat huruf kecil')
  .regex(/[A-Z]/, 'Harus memuat huruf besar')
  .regex(/[0-9]/, 'Harus memuat angka');

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter')
    .max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Hanya huruf, angka, titik, garis bawah/dash'),
  fullName: z.string().trim().min(2, 'Nama lengkap wajib diisi').max(120),
  email: z.email('Email tidak valid').max(190).optional().or(z.literal('')),
  role: z.enum(['ADMIN', 'SUPERVISOR', 'VIEWER']),
  password: passwordRules,
});

const editSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap wajib diisi').max(120),
  email: z.email('Email tidak valid').max(190).optional().or(z.literal('')),
  role: z.enum(['ADMIN', 'SUPERVISOR', 'VIEWER']),
  isActive: z.boolean(),
  password: z.union([passwordRules, z.literal('')]),
});

export default function UsersPage() {
  const queryClient = useQueryClient();
  const { user: me } = useSession();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null); // null | { mode:'create' } | { mode:'edit', user }

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', { page, search }],
    queryFn: () => listUsers({ page, pageSize: 20, search: search || undefined }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });

  const createMut = useMutation({
    mutationFn: createUser,
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }) => updateUser(id, payload),
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
  });

  const rows = usersQuery.data?.data ?? [];
  const meta = usersQuery.data?.meta;

  return (
    <div>
      <PageHeader
        title="Pengguna"
        description="Kelola akun petugas dan hak akses mereka."
        actions={
          <Button onClick={() => setDialog({ mode: 'create' })}>
            <Plus aria-hidden="true" className="size-4" />
            Tambah pengguna
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <Input
          type="search"
          placeholder="Cari username atau nama…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
          aria-label="Cari pengguna"
        />
      </div>

      <Card>
        {usersQuery.isLoading ? (
          <LoadingState />
        ) : usersQuery.isError ? (
          <ErrorState description={usersQuery.error.message} onRetry={() => usersQuery.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="Tidak ada pengguna"
            description="Tidak ada akun yang cocok dengan pencarian Anda."
          />
        ) : (
          <>
            <Table>
              <thead>
                <TR>
                  <TH>Username</TH>
                  <TH>Nama lengkap</TH>
                  <TH>Role</TH>
                  <TH>Status</TH>
                  <TH>Login terakhir</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <TR key={u.id}>
                    <TD className="font-medium">{u.username}</TD>
                    <TD>
                      {u.fullName}
                      {u.email && <p className="text-xs text-muted">{u.email}</p>}
                    </TD>
                    <TD>
                      <Badge tone={u.role === 'ADMIN' ? 'info' : 'neutral'}>
                        {ROLES.find((r) => r.value === u.role)?.label ?? u.role}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge tone={u.isActive ? 'success' : 'danger'}>
                        {u.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </TD>
                    <TD className="text-muted">{formatDateTime(u.lastLoginAt)}</TD>
                    <TD className="text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setDialog({ mode: 'edit', user: u })}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Ubah
                      </Button>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={meta} onPageChange={setPage} disabled={usersQuery.isFetching} />
          </>
        )}
      </Card>

      {dialog?.mode === 'create' && (
        <UserFormDialog
          title="Tambah pengguna"
          submitLabel="Buat pengguna"
          error={createMut.error?.message}
          loading={createMut.isPending}
          onSubmit={(values) => createMut.mutate(values)}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.mode === 'edit' && (
        <UserFormDialog
          key={dialog.user.id}
          mode="edit"
          initial={dialog.user}
          title={`Ubah ${dialog.user.username}`}
          submitLabel="Simpan perubahan"
          error={updateMut.error?.message}
          loading={updateMut.isPending}
          selfLock={dialog.user.id === me?.id}
          onSubmit={(values) => {
            const payload = { ...values };
            // Blank password field means "keep current".
            if (!payload.password) delete payload.password;
            if (!payload.email) payload.email = null;
            updateMut.mutate({ id: dialog.user.id, payload });
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function UserFormDialog({
  mode = 'create',
  initial,
  title,
  submitLabel,
  error,
  loading,
  selfLock = false,
  onSubmit,
  onClose,
}) {
  const schema = mode === 'create' ? createSchema : editSchema;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues:
      mode === 'create'
        ? { username: '', fullName: '', email: '', role: 'VIEWER', password: '' }
        : {
            fullName: initial.fullName ?? '',
            email: initial.email ?? '',
            role: initial.role ?? 'VIEWER',
            isActive: initial.isActive ?? true,
            password: '',
          },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={
        mode === 'create'
          ? 'Akun baru akan dibuat dengan password yang ditentukan.'
          : 'Kosongkan password jika tidak ingin mengubahnya.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={loading}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {mode === 'create' && (
          <Field label="Username" id="f-username" required error={errors.username?.message}>
            {(p) => (
              <Input
                id="f-username"
                autoComplete="off"
                autoCapitalize="none"
                invalid={Boolean(errors.username)}
                {...p}
                {...register('username')}
              />
            )}
          </Field>
        )}

        <Field label="Nama lengkap" id="f-fullName" required error={errors.fullName?.message}>
          {(p) => (
            <Input
              id="f-fullName"
              invalid={Boolean(errors.fullName)}
              {...p}
              {...register('fullName')}
            />
          )}
        </Field>

        <Field label="Email" id="f-email" error={errors.email?.message}>
          {(p) => (
            <Input
              id="f-email"
              type="email"
              invalid={Boolean(errors.email)}
              {...p}
              {...register('email')}
            />
          )}
        </Field>

        <Field label="Role" id="f-role" required error={errors.role?.message}>
          {(p) => (
            <Select id="f-role" {...p} {...register('role')}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {mode === 'edit' && (
          <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[#16A34A]"
              disabled={selfLock}
              {...register('isActive')}
            />
            Akun aktif
            {selfLock && (
              <span className="text-xs text-muted">(akun sendiri tidak bisa dinonaktifkan)</span>
            )}
          </label>
        )}

        <Field
          label={mode === 'create' ? 'Password' : 'Password baru'}
          id="f-password"
          required={mode === 'create'}
          hint="Minimal 12 karakter, memuat huruf besar, kecil, dan angka."
          error={errors.password?.message}
        >
          {(p) => (
            <Input
              id="f-password"
              type="password"
              autoComplete="new-password"
              invalid={Boolean(errors.password)}
              {...p}
              {...register('password')}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}
