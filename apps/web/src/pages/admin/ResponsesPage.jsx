import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { ClipboardList, Eye, FileDown, FileUp } from 'lucide-react';
import { api } from '../../services/api';
import { listResponses, getResponseDetail } from '../../services/responses';
import { listPeriods } from '../../services/periods';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Select } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';
import { Pagination } from '../../components/ui/Pagination';

const SOURCE_TONE = { WEB: 'neutral', IMPORT: 'info' };
const SOURCE_LABEL = { WEB: 'Web', IMPORT: 'Import' };

export default function ResponsesPage() {
  const [page, setPage] = useState(1);
  const [periodId, setPeriodId] = useState('');
  const [detail, setDetail] = useState(null);

  const listQuery = useQuery({
    queryKey: ['admin', 'responses', { page, periodId }],
    queryFn: () =>
      listResponses({
        page,
        pageSize: 20,
        periodId: periodId || undefined,
      }),
  });

  const periodsQuery = useQuery({
    queryKey: ['admin', 'periods', { pageSize: 100 }],
    queryFn: () => listPeriods({ pageSize: 100 }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'response-detail', detail?.id],
    queryFn: () => getResponseDetail(detail.id),
    enabled: !!detail,
  });

  // Binary export — axios returns the raw payload; build a blob URL for download.
  const exportMutation = useMutation({
    mutationFn: async ({ format }) => {
      const res = await api.get('/admin/responses/export', {
        responseType: 'arraybuffer',
        params: { format },
      });
      const filename =
        res.headers?.['content-disposition']?.match(/filename="([^"]+)"/)?.[1] ??
        `respons-${Date.now()}.${format}`;
      const url = URL.createObjectURL(
        new Blob([res.data], { type: res.headers?.['content-type'] ?? undefined }),
      );
      return { filename, url, rowCount: Number(res.headers?.['x-row-count'] ?? 0) };
    },
  });

  const periods = periodsQuery.data?.data ?? [];
  const rows = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta;

  return (
    <div>
      <PageHeader
        title="Respons Survei"
        description="Pengumpulan survei dari publik — daftar, detail, dan ekspor ringkas."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => exportMutation.mutate({ format: 'csv' })}
              disabled={exportMutation.isPending || rows.length === 0}
            >
              <FileDown aria-hidden="true" className="size-4" />
              Ekspor CSV
            </Button>
            <Button
              onClick={() => exportMutation.mutate({ format: 'xlsx' })}
              disabled={exportMutation.isPending || rows.length === 0}
            >
              <FileUp aria-hidden="true" className="size-4" />
              Ekspor XLSX
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="f-filter-period" className="text-sm font-medium text-ink">
          Periode survei
        </label>
        <Select
          id="f-filter-period"
          value={periodId}
          onChange={(e) => {
            setPeriodId(e.target.value);
            setPage(1);
          }}
          className="max-w-xs rounded-md border border-line px-3 py-2 text-sm text-ink"
          aria-label="Saring berdasarkan periode survei"
        >
          <option value="">— Semua periode —</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </Select>
      </div>

      <Card>
        {listQuery.isLoading ? (
          <LoadingState />
        ) : listQuery.isError ? (
          <ErrorState description={listQuery.error.message} onRetry={() => listQuery.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={ClipboardList} title="Tidak ada respons survei" />
        ) : (
          <>
            <Table>
              <thead>
                <TR>
                  <TH>Referensi</TH>
                  <TH>Periode</TH>
                  <TH>Sumber</TH>
                  <TH>Jawaban</TH>
                  <TH>Waktu Kirim</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD className="font-medium">{r.submissionRef}</TD>
                    <TD>
                      <Badge tone="neutral">{r.period?.code}</Badge>
                    </TD>
                    <TD>
                      <Badge tone={SOURCE_TONE[r.source] ?? 'neutral'}>
                        {SOURCE_LABEL[r.source] ?? r.source}
                      </Badge>
                    </TD>
                    <TD>{r.answerCount} jawaban</TD>
                    <TD className="text-muted">{formatDateTime(r.submittedAt)}</TD>
                    <TD className="text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setDetail(r)}
                        aria-label={`Lihat detail respons ${r.submissionRef}`}
                      >
                        <Eye aria-hidden="true" className="size-3.5" />
                        Lihat
                      </Button>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={meta} onPageChange={setPage} disabled={listQuery.isFetching} />
          </>
        )}
      </Card>

      {detail && (
        <ResponseDetail ref2={detail} query={detailQuery} onClose={() => setDetail(null)} />
      )}

      {exportMutation.isSuccess && exportMutation.data?.url && (
        <DownloadCard file={exportMutation.data} onDone={() => exportMutation.reset()} />
      )}
      {exportMutation.isError && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Gagal mengekspor respons survei: {exportMutation.error.message}
        </div>
      )}
    </div>
  );
}

function ResponseDetail({ ref2, query, onClose }) {
  const d = query.data?.data;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Detail respons — ${ref2.submissionRef}`}
      description={`Periode ${ref2.period?.name} · ${formatDateTime(ref2.submittedAt)}`}
      className="max-w-4xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {query.isLoading && <LoadingState />}
        {query.isError && <ErrorState description={query.error.message} />}
        {d && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone="neutral">{d.source}</Badge>
              <Badge tone="success">{formatDateTime(d.submittedAt)}</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <th className="px-3 py-2 text-left font-medium text-ink">
                      {d.questionnaireVersion ? 'Elemen / Soal' : 'Soal'}
                    </th>
                    <th className="px-3 py-2 text-right font-medium text-ink">Jawaban</th>
                    <th className="px-3 py-2 text-right font-medium text-ink">Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {d.answers.map((a) => (
                    <tr key={a.id} className="border-b border-line last:border-0">
                      <td className="px-3 py-2 text-ink">
                        <span className="font-medium">{a.question.label}</span>
                        <span className="ml-2 text-xs text-muted">[{a.question.code}]</span>
                      </td>
                      <td className="px-3 py-2 text-right text-ink">{a.displayValue}</td>
                      <td className="px-3 py-2 text-right text-muted">{a.score ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function DownloadCard({ file, onDone }) {
  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-md border border-line bg-white px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">Ekspor siap diunduh</p>
        <p className="break-all text-xs text-muted">
          {file.filename} · {file.rowCount} respons
        </p>
      </div>
      <div className="flex gap-2">
        <a
          href={file.url}
          download={file.filename}
          className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-primary-2 sm:flex-none"
        >
          <FileDown aria-hidden="true" className="size-4" />
          Unduh
        </a>
        <Button variant="secondary" className="flex-1 sm:flex-none" onClick={onDone}>
          Tutup
        </Button>
      </div>
    </div>
  );
}
