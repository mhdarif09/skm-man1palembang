import { useState } from 'react';
import { Flag, Plus } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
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
import { listPeriods, createPeriod, activatePeriod, closePeriod } from '../../services/periods';
import { listQuestionnaires } from '../../services/questionnaire';

const STATUS_TONE = { DRAFT: 'warning', ACTIVE: 'success', CLOSED: 'neutral' };
const STATUS_LABEL = { DRAFT: 'Draf', ACTIVE: 'Aktif', CLOSED: 'Selesai' };

const periodCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Kode hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  startsAt: z.coerce.date({ message: 'Tanggal tidak valid' }),
  endsAt: z.coerce.date({ message: 'Tanggal tidak valid' }),
  questionnaireVersionId: z.string().min(1, 'Pilih versi kuesioner'),
});

export default function PeriodsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const listQuery = useQuery({
    queryKey: ['admin', 'periods', { page, search }],
    queryFn: () => listPeriods({ page, pageSize: 20, search: search || undefined }),
  });

  const create = useMutation({
    mutationFn: createPeriod,
    onSuccess: async () => {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'periods'] });
    },
  });

  const activate = useMutation({
    mutationFn: (id) => activatePeriod(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'periods'] }),
  });
  const close = useMutation({
    mutationFn: (id) => closePeriod(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'periods'] }),
  });

  const rows = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta;

  return (
    <div>
      <PageHeader
        title="Periode Survei"
        description="Jangkauan survei. Setiap periode menunjuk satu kuesioner yang terbit."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" className="size-4" />
            Buat periode survei
          </Button>
        }
      />

      {creating && (
        <PeriodFormDialog
          error={create.error?.message}
          loading={create.isPending}
          onSubmit={(values) => create.mutate(values)}
          onClose={() => setCreating(false)}
        />
      )}

      <div className="mb-4">
        <input
          type="search"
          placeholder="Cari kode atau nama periode…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-full max-w-xs rounded-md border border-line px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
          aria-label="Cari periode survei"
        />
      </div>

      <Card>
        {listQuery.isLoading ? (
          <LoadingState />
        ) : listQuery.isError ? (
          <ErrorState description={listQuery.error.message} onRetry={() => listQuery.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Flag} title="Belum ada periode survei" />
        ) : (
          <>
            <Table>
              <thead>
                <TR>
                  <TH>Kode</TH>
                  <TH>Nama</TH>
                  <TH>Versi kuesioner</TH>
                  <TH>Status</TH>
                  <TH>Mulai / Selesai</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <TR key={p.id}>
                    <TD className="font-medium">{p.code}</TD>
                    <TD>
                      {p.name}
                      {p.description && (
                        <p className="mt-0.5 max-w-64 truncate text-xs text-muted">
                          {p.description}
                        </p>
                      )}
                    </TD>
                    <TD>v{p.questionnaireVersion?.version}</TD>
                    <TD>
                      <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>
                        {STATUS_LABEL[p.status] ?? p.status}
                      </Badge>
                    </TD>
                    <TD className="text-muted">
                      {formatDateTime(p.startsAt)}
                      <br />
                      {formatDateTime(p.endsAt)}
                    </TD>
                    <TD className="text-right">
                      {p.status === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => activate.mutate(p.id)}
                          loading={activate.isPending}
                        >
                          Aktifkan
                        </Button>
                      )}
                      {p.status === 'ACTIVE' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => close.mutate(p.id)}
                          loading={close.isPending}
                        >
                          Tutup
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={meta} onPageChange={setPage} disabled={listQuery.isFetching} />
          </>
        )}
      </Card>
    </div>
  );
}

function computeDefaults() {
  return {
    code: '',
    name: '',
    description: '',
    startsAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 16),
    questionnaireVersionId: '',
  };
}

function PeriodFormDialog({ error, loading, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(periodCreateSchema),
    defaultValues: computeDefaults(),
  });

  const versionId = useWatch({ control, name: 'questionnaireVersionId' });
  const { data: qData } = useQuery({
    queryKey: ['admin', 'questionnaire-versions-published'],
    queryFn: () => listQuestionnaires({ pageSize: 50 }),
  });
  const publishedVersions =
    qData?.data.flatMap((q) =>
      q.latest ? [{ ...q.latest, questionnaire: { code: q.code, name: q.name } }] : [],
    ) ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      title="Buat periode survei"
      description="Periode baru dapat diaktifkan setelah kuesioner terbit."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={loading}>
            Buat periode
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Kode periode" id="p-code" required error={errors.code?.message}>
            {(p) => (
              <Input
                id="p-code"
                placeholder="PER-2026-GANJIL"
                autoComplete="off"
                invalid={Boolean(errors.code)}
                {...p}
                {...register('code')}
              />
            )}
          </Field>

          <Field label="Nama periode" id="p-name" required error={errors.name?.message}>
            {(p) => (
              <Input
                id="p-name"
                placeholder="Survei Posisi Manajer Semester Ganti"
                invalid={Boolean(errors.name)}
                {...p}
                {...register('name')}
              />
            )}
          </Field>
        </div>

        <Field label="Deskripsi" id="p-desc" error={errors.description?.message}>
          {(p) => (
            <Input
              id="p-desc"
              placeholder="Opsional — konteks survei"
              invalid={Boolean(errors.description)}
              {...p}
              {...register('description')}
            />
          )}
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Dimulai" id="p-starts" required error={errors.startsAt?.message}>
            {(p) => (
              <Input
                id="p-starts"
                type="datetime-local"
                invalid={Boolean(errors.startsAt)}
                {...p}
                {...register('startsAt')}
              />
            )}
          </Field>

          <Field label="Berakhir" id="p-ends" required error={errors.endsAt?.message}>
            {(p) => (
              <Input
                id="p-ends"
                type="datetime-local"
                invalid={Boolean(errors.endsAt)}
                {...p}
                {...register('endsAt')}
              />
            )}
          </Field>
        </div>

        <Field
          label="Versi kuesioner (terbit)"
          id="p-version"
          required
          hint={
            publishedVersions.length === 0
              ? 'Belum ada versi kuesioner terbit.'
              : 'Pilih versi yang akan dipakai.'
          }
          error={errors.questionnaireVersionId?.message}
        >
          {(p) => (
            <Select
              id="p-version"
              invalid={Boolean(errors.questionnaireVersionId)}
              {...p}
              {...register('questionnaireVersionId')}
            >
              <option value="">— Pilih versi kuesioner —</option>
              {publishedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} — {v.questionnaire.code} · {v.questionnaire.name}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {versionId && !publishedVersions.some((v) => v.id === versionId) && (
          <p className="rounded-md bg-surface px-3 py-2 text-xs text-muted">
            Pastikan versi terbit sudah ada di atas. Periode tidak dapat aktif sebelum kuesioner
            diterbitkan.
          </p>
        )}
      </form>
    </Dialog>
  );
}
