import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowLeft, FileText, Pencil } from 'lucide-react';
import { getQuestionnaire, listVersions, createDraftVersion } from '../../services/questionnaire';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardHeader, CardBody } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Textarea } from '../../components/ui/Field';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

const STATUS_TONE = { DRAFT: 'warning', PUBLISHED: 'success', ARCHIVED: 'neutral' };
const STATUS_LABEL = { DRAFT: 'Draf', PUBLISHED: 'Terbit', ARCHIVED: 'Arsip' };

export default function QuestionnaireDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [creatingDraft, setCreatingDraft] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['admin', 'questionnaire', id],
    queryFn: () => getQuestionnaire(id),
  });

  const versionsQuery = useQuery({
    queryKey: ['admin', 'questionnaire', id, 'versions'],
    queryFn: () => listVersions(id, { page: 1, pageSize: 50 }),
  });

  const createDraftMut = useMutation({
    mutationFn: (payload) => createDraftVersion(id, payload),
    onSuccess: async () => {
      setCreatingDraft(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaire', id] });
    },
  });

  if (detailQuery.isLoading) return <LoadingState />;
  if (detailQuery.isError) {
    return (
      <ErrorState description={detailQuery.error.message} onRetry={() => detailQuery.refetch()} />
    );
  }

  const q = detailQuery.data?.data;
  const versions = versionsQuery.data?.data ?? [];
  const hasDraft = versions.some((v) => v.status === 'DRAFT');

  return (
    <div>
      <Link
        to="/admin/kuesioner"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Semua kuesioner
      </Link>

      <PageHeader
        title={q.name}
        description={q.description || `Kode: ${q.code}`}
        actions={
          <Button onClick={() => setCreatingDraft(true)} disabled={hasDraft}>
            <Plus aria-hidden="true" className="size-4" />
            Versi draf baru
          </Button>
        }
      />

      {hasDraft && (
        <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Masih ada versi draf yang belum diterbitkan. Terbitkan atau selesaikan draf tersebut
          sebelum membuat versi baru.
        </p>
      )}

      <Card>
        <CardHeader
          title="Versi instrumen"
          description="Setiap periode survei menunjuk ke satu versi yang sudah diterbitkan."
        />
        {versionsQuery.isLoading ? (
          <LoadingState />
        ) : versions.length === 0 ? (
          <EmptyState icon={FileText} title="Belum ada versi" />
        ) : (
          <Table>
            <thead>
              <TR>
                <TH>Versi</TH>
                <TH>Status</TH>
                <TH>Elemen</TH>
                <TH>Diterbitkan</TH>
                <TH>Catatan</TH>
                <TH className="text-right">Aksi</TH>
              </TR>
            </thead>
            <tbody>
              {versions.map((v) => (
                <TR key={v.id}>
                  <TD className="font-medium">v{v.version}</TD>
                  <TD>
                    <Badge tone={STATUS_TONE[v.status] ?? 'neutral'}>
                      {STATUS_LABEL[v.status] ?? v.status}
                    </Badge>
                  </TD>
                  <TD className="text-muted">{v.elementCount}</TD>
                  <TD className="text-muted">
                    {v.publishedAt ? formatDateTime(v.publishedAt) : '—'}
                    {v.publishedBy && <p className="text-xs">oleh {v.publishedBy.username}</p>}
                  </TD>
                  <TD className="max-w-56 truncate text-muted">{v.notes || '—'}</TD>
                  <TD className="text-right">
                    <Link
                      to={`/admin/kuesioner/${id}/versi/${v.id}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-medium text-primary hover:bg-surface"
                    >
                      {v.status === 'DRAFT' ? (
                        <Pencil aria-hidden="true" className="size-3.5" />
                      ) : (
                        <FileText aria-hidden="true" className="size-3.5" />
                      )}
                      {v.status === 'DRAFT' ? 'Edit' : 'Lihat'}
                    </Link>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Tentang versi" />
        <CardBody className="text-sm text-muted">
          <ul className="list-disc space-y-1 pl-5">
            <li>Hanya satu versi draf yang boleh terbuka pada satu waktu.</li>
            <li>
              Setelah diterbitkan, isi versi dibekukan (immutable) — perubahan dilakukan lewat versi
              baru.
            </li>
            <li>Respons yang sudah masuk selalu terikat pada versi yang dipakai saat survei.</li>
          </ul>
        </CardBody>
      </Card>

      {creatingDraft && (
        <Dialog
          open
          onClose={() => setCreatingDraft(false)}
          title="Buat versi draf baru"
          description="Versi baru dimulai kosong — elemen dan soal ditambahkan melalui editor versi."
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => setCreatingDraft(false)}
                disabled={createDraftMut.isPending}
              >
                Batal
              </Button>
              <Button onClick={() => createDraftMut.mutate({})} loading={createDraftMut.isPending}>
                Buat draf
              </Button>
            </>
          }
        >
          <DraftNoteForm
            error={createDraftMut.error?.message}
            onSubmit={(values) => createDraftMut.mutate(values)}
          />
        </Dialog>
      )}
    </div>
  );
}

function DraftNoteForm({ error, onSubmit }) {
  const [notes, setNotes] = useState('');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ notes: notes || undefined });
      }}
      className="flex flex-col gap-4"
    >
      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      <Field label="Catatan versi (opsional)" id="v-notes">
        {(p) => (
          <Textarea
            id="v-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            {...p}
          />
        )}
      </Field>
    </form>
  );
}
