import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, ClipboardList, ChevronRight } from 'lucide-react';
import { listQuestionnaires, createQuestionnaire } from '../../services/questionnaire';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

const createSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
});

const STATUS_TONE = { DRAFT: 'warning', PUBLISHED: 'success', ARCHIVED: 'neutral' };
const STATUS_LABEL = { DRAFT: 'Draf', PUBLISHED: 'Terbit', ARCHIVED: 'Arsip' };

export default function QuestionnairesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const listQuery = useQuery({
    queryKey: ['admin', 'questionnaires', { page, search }],
    queryFn: () => listQuestionnaires({ page, pageSize: 20, search: search || undefined }),
  });

  const createMut = useMutation({
    mutationFn: createQuestionnaire,
    onSuccess: async () => {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaires'] });
    },
  });

  const rows = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta;

  return (
    <div>
      <PageHeader
        title="Kuesioner"
        description="Instrumen survei dan versinya. Versi yang sudah terbit tidak dapat diubah lagi."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" className="size-4" />
            Kuesioner baru
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <Input
          type="search"
          placeholder="Cari kode atau nama kuesioner…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
          aria-label="Cari kuesioner"
        />
      </div>

      <Card>
        {listQuery.isLoading ? (
          <LoadingState />
        ) : listQuery.isError ? (
          <ErrorState description={listQuery.error.message} onRetry={() => listQuery.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="Belum ada kuesioner"
            description="Buat instrumen survei pertama untuk memulai."
            action={
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" className="size-4" />
                Kuesioner baru
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <TR>
                  <TH>Kode</TH>
                  <TH>Nama</TH>
                  <TH>Versi terbaru</TH>
                  <TH>Total versi</TH>
                  <TH>Diperbarui</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </thead>
              <tbody>
                {rows.map((q) => (
                  <TR key={q.id}>
                    <TD className="font-medium">{q.code}</TD>
                    <TD>
                      {q.name}
                      {q.description && (
                        <p className="mt-0.5 max-w-md truncate text-xs text-muted">
                          {q.description}
                        </p>
                      )}
                    </TD>
                    <TD>
                      {q.latest ? (
                        <Badge tone={STATUS_TONE[q.latest.status] ?? 'neutral'}>
                          v{q.latest.version} · {STATUS_LABEL[q.latest.status] ?? q.latest.status}
                        </Badge>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TD>
                    <TD className="text-muted">{q.versionCount}</TD>
                    <TD className="text-muted">{formatDateTime(q.updatedAt)}</TD>
                    <TD className="text-right">
                      <Link
                        to={`/admin/kuesioner/${q.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-medium text-primary hover:bg-surface"
                      >
                        Kelola
                        <ChevronRight aria-hidden="true" className="size-3.5" />
                      </Link>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={meta} onPageChange={setPage} disabled={listQuery.isFetching} />
          </>
        )}
      </Card>

      {creating && (
        <QuestionnaireFormDialog
          error={createMut.error?.message}
          loading={createMut.isPending}
          onSubmit={(values) => createMut.mutate(values)}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}

function QuestionnaireFormDialog({ error, loading, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createSchema),
    defaultValues: { code: '', name: '', description: '' },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Kuesioner baru"
      description="Instrumen baru otomatis memulai dengan versi draf v1."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={loading}>
            Buat kuesioner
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

        <Field label="Kode" id="q-code" required error={errors.code?.message}>
          {(p) => (
            <Input
              id="q-code"
              placeholder="SKM-2026"
              autoComplete="off"
              invalid={Boolean(errors.code)}
              {...p}
              {...register('code')}
            />
          )}
        </Field>

        <Field label="Nama" id="q-name" required error={errors.name?.message}>
          {(p) => (
            <Input
              id="q-name"
              placeholder="Survei Kepuasan Masyarakat 2026"
              invalid={Boolean(errors.name)}
              {...p}
              {...register('name')}
            />
          )}
        </Field>

        <Field label="Deskripsi" id="q-desc" error={errors.description?.message}>
          {(p) => (
            <Textarea
              id="q-desc"
              rows={3}
              invalid={Boolean(errors.description)}
              {...p}
              {...register('description')}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}
