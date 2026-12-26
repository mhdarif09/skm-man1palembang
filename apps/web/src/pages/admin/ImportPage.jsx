import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, Eye, RotateCcw, FileDown, FileSpreadsheet } from 'lucide-react';
import {
  previewImport,
  commitImport,
  rollbackImport,
  listImportBatches,
} from '../../services/imports';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardBody } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select } from '../../components/ui/Field';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

const STATUS_TONE = {
  DRY_RUN: 'neutral',
  COMMITTED: 'success',
  ROLLED_BACK: 'neutral',
  FAILED: 'danger',
};
const STATUS_LABEL = {
  DRY_RUN: 'Pratinput',
  COMMITTED: 'Diimpor',
  ROLLED_BACK: 'Dibatalkan',
  FAILED: 'Gagal',
};

/**
 * Excel import — upload → dry-run preview → transactional commit.
 * Headers of the workbook are matched to questions by verbatim wording;
 * unmatched columns on a DRAFT version are created as new questions.
 */
export default function ImportPage() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  // Manual column mapping for workbook headers whose wording changed: normalizedHeader → questionId
  const [mappings, setMappings] = useState({});

  const previewMutation = useMutation({
    mutationFn: previewImport,
    onSuccess: (res) => {
      setPreview(res?.data ?? null);
      setMappings({});
    },
  });

  const commitMutation = useMutation({
    mutationFn: commitImport,
    onSuccess: (data) => {
      setPreview(null);
      setMappings({});
      queryClient.invalidateQueries({ queryKey: ['admin', 'import-batches'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'responses'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaires'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'periods'] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      queryClient.invalidateQueries({ queryKey: ['survey'] });
      return data;
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: rollbackImport,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'import-batches'] }),
  });

  const batchesQuery = useQuery({
    queryKey: ['admin', 'import-batches'],
    queryFn: () => listImportBatches({ pageSize: 20 }),
    retry: false,
  });

  const batches = batchesQuery.data?.data ?? [];
  const commitResult = commitMutation.data?.data;
  const unmappedColumns = (preview?.mappedQuestions ?? []).filter(
    (m) => !m.isTimestamp && !m.question && !m.willCreate && !mappings[m.normalized],
  );

  return (
    <div>
      <PageHeader
        title="Impor Excel"
        description="Unggah workbook survei → lihat pratinput (jumlah baris valid) → impor transaksional. Jawaban disimpan sebagai respons baru (sumber: Impor)."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => batchesQuery.refetch()}
            disabled={batchesQuery.isFetching}
          >
            <FileDown aria-hidden="true" className="size-4" />
            Refresh riwayat
          </Button>
        }
      />

      {/* ── Upload + preview ── */}
      <Card>
        <CardBody className="flex flex-col gap-5">
          <Field
            label="File Excel"
            id="import-file"
            hint="Format: Excel (.xlsx) dengan kolom waktu (Timestamp) dan kolom soal berisi jawaban."
            required
          >
            {(p) => (
              <Input
                id="import-file"
                type="file"
                accept=".xlsx,.xls"
                className="h-auto max-w-full py-2 text-xs sm:text-sm"
                {...p}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPreview(null);
                  e.target.value = ''; // allow re-uploading the same file
                }}
              />
            )}
          </Field>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => previewMutation.mutate(file)}
              disabled={!file || previewMutation.isPending}
              loading={previewMutation.isPending}
            >
              <Eye aria-hidden="true" className="size-4" />
              Pratinput
            </Button>
            {preview && (
              <span className="text-sm text-muted">
                {preview.file?.name} — {preview.rowTotal ?? 0} baris, {preview.validRows ?? 0} valid
              </span>
            )}
          </div>

          {previewMutation.isError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              Gagal membaca file: {previewMutation.error?.message}
            </div>
          )}
        </CardBody>
      </Card>

      {/* ── Preview result ── */}
      {preview && (
        <Card>
          <CardBody className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Pratinput — {preview.selectedSheet}
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  {preview.file?.name} · {preview.file?.size} byte · Periode:{' '}
                  {preview.period?.code ?? (
                    <span className="font-medium text-red-700">Tidak ada periode aktif</span>
                  )}
                </p>
              </div>
              <Button
                onClick={() =>
                  commitMutation.mutate({ file, bootstrap: !!preview.bootstrap, mappings })
                }
                loading={commitMutation.isPending}
                disabled={!preview || commitMutation.isPending}
                className="w-full sm:w-auto"
              >
                <Upload aria-hidden="true" className="size-4" />
                {preview.bootstrap
                  ? `Buat soal & impor (${preview.validRows ?? 0} baris)`
                  : `Impor (${preview.validRows ?? 0} baris)`}
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded-md bg-surface px-3 py-2 text-xs text-muted">
                Baris <span className="font-medium text-ink">{preview.rowTotal ?? 0}</span>
              </span>
              <span className="rounded-md bg-surface px-3 py-2 text-xs text-muted">
                Valid <span className="font-medium text-ink">{preview.validRows ?? 0}</span>
              </span>
              <span className="rounded-md bg-surface px-3 py-2 text-xs text-muted">
                Tidak valid <span className="font-medium text-ink">{preview.invalidRows ?? 0}</span>
              </span>
            </div>

            {preview.bootstrap && (
              <div
                role="status"
                className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                Belum ada periode survei aktif. Impor ini akan{' '}
                <strong>membuat kuesioner, soal, opsi jawaban, dan periode aktif</strong> otomatis
                dari kolom file Excel, lalu mengimpor jawabannya.
              </div>
            )}

            {unmappedColumns.length > 0 && (
              <div
                role="status"
                className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                {unmappedColumns.length} kolom belum dipetakan ke soal. Pilih soal yang sesuai di
                kolom <strong>Pemetaan</strong> bila redaksi kolom berubah; jika dibiarkan, jawaban
                pada kolom tersebut diabaikan.
              </div>
            )}

            <div>
              <h3 className="text-sm font-medium text-ink">Soal &amp; kecocokan</h3>
              <Table>
                <thead>
                  <TR>
                    <TH>Kolom workbook</TH>
                    <TH>Soal</TH>
                    <TH>Pemetaan</TH>
                  </TR>
                </thead>
                <tbody>
                  {(preview.mappedQuestions ?? []).map((m, i) => {
                    const manualId = mappings[m.normalized] ?? '';
                    const manualTarget = manualId
                      ? (preview.availableQuestions ?? []).find((q) => q.id === manualId)
                      : null;
                    const shownQuestion = m.question ?? manualTarget;
                    const isManual =
                      m.matchedBy === 'mapping' || (!m.question && Boolean(manualTarget));
                    return (
                      <TR key={i}>
                        <TD className="max-w-xs truncate" title={m.header}>
                          {m.header || <span className="text-muted">(waktu)</span>}
                        </TD>
                        <TD>
                          {shownQuestion ? (
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-ink">{shownQuestion.label}</span>
                              <span className="text-xs text-muted">[{shownQuestion.code}]</span>
                              {m.willCreate && <Badge tone="warning">Akan dibuat</Badge>}
                              {m.created && <Badge tone="success">Dibuat</Badge>}
                              {isManual && <Badge tone="info">Manual</Badge>}
                              {shownQuestion.type === 'SINGLE_CHOICE' &&
                                shownQuestion.answerOptions?.length > 0 && (
                                  <span className="text-xs text-muted">
                                    ({shownQuestion.answerOptions.length} opsi)
                                  </span>
                                )}
                            </span>
                          ) : (
                            <span className="text-muted">
                              {m.isTimestamp ? '-' : 'Tidak ditemukan'}
                            </span>
                          )}
                        </TD>
                        <TD>
                          {m.isTimestamp ? (
                            <span className="text-xs text-muted">Kolom waktu</span>
                          ) : preview.bootstrap ? (
                            <span className="text-xs text-muted">Dibuat otomatis</span>
                          ) : (
                            <Select
                              aria-label={`Pemetaan kolom ${m.header}`}
                              value={manualId}
                              className="h-9 min-w-44 text-xs"
                              onChange={(e) => {
                                const value = e.target.value;
                                setMappings((prev) => {
                                  const next = { ...prev };
                                  if (value) next[m.normalized] = value;
                                  else delete next[m.normalized];
                                  return next;
                                });
                              }}
                            >
                              <option value="">
                                {m.question && m.matchedBy !== 'mapping'
                                  ? `Otomatis: ${m.question.code}`
                                  : '— Pilih soal —'}
                              </option>
                              {(preview.availableQuestions ?? []).map((q) => (
                                <option key={q.id} value={q.id}>
                                  {q.code} — {q.label}
                                </option>
                              ))}
                            </Select>
                          )}
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            {(preview.rows ?? [])
              .filter((r) => r.errors?.length > 0)
              .slice(0, 10)
              .map((r) => (
                <p key={r.rowNumber} className="text-xs text-red-700">
                  Baris {r.rowNumber}: {r.errors.map((e) => e.message).join('; ')}
                </p>
              ))}

            {commitMutation.isError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                Impor gagal: {commitMutation.error?.message}
              </div>
            )}

            {commitResult && (
              <div role="status" className="rounded-md border border-line bg-surface px-4 py-3">
                <p className="text-sm font-medium text-ink">
                  Impor berhasil — {commitResult.importedCount} respons baru diimpor
                  {commitResult.skippedDuplicate > 0
                    ? ` · ${commitResult.skippedDuplicate} duplikat dilewati`
                    : ''}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Batch <span className="font-medium">{commitResult.id}</span> ·{' '}
                  {commitResult.filename}
                </p>
                {commitResult.bootstrapped && (
                  <p className="mt-1 text-xs text-muted">
                    Kuesioner, soal, dan periode{' '}
                    <span className="font-medium">{commitResult.bootstrapped.periodCode}</span>{' '}
                    dibuat otomatis dari file Excel.
                  </p>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* ── Batches ── */}
      <div className="mt-6">
        <h2 className="mb-3 text-lg font-semibold text-ink">Riwayat impor</h2>
        <Card>
          {batchesQuery.isLoading ? (
            <LoadingState />
          ) : batchesQuery.isError ? (
            <ErrorState
              description={batchesQuery.error?.message}
              onRetry={() => batchesQuery.refetch()}
            />
          ) : batches.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="Belum ada batch impor"
              description="Unggah workbook Excel untuk memulai."
            />
          ) : (
            <Table>
              <thead>
                <TR>
                  <TH>File</TH>
                  <TH>Status</TH>
                  <TH>Baris</TH>
                  <TH>Diimpor</TH>
                  <TH>Duplikat</TH>
                  <TH>Terkait</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <TR key={b.id}>
                    <TD className="max-w-sm truncate font-medium">{b.filename}</TD>
                    <TD>
                      <Badge tone={STATUS_TONE[b.status] ?? 'neutral'}>
                        {STATUS_LABEL[b.status] ?? b.status}
                      </Badge>
                    </TD>
                    <TD>{b.rowTotal}</TD>
                    <TD>{b.importedCount}</TD>
                    <TD>{b.skippedDuplicate}</TD>
                    <TD className="text-muted">
                      {b.createdAt ? formatDateTime(b.createdAt) : '—'}
                    </TD>
                    <TD className="text-right">
                      {b.status === 'COMMITTED' && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => rollbackMutation.mutate(b.id)}
                          loading={rollbackMutation.isPending}
                        >
                          <RotateCcw aria-hidden="true" className="size-3.5" />
                          Rollback
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        {rollbackMutation.isError && (
          <div
            role="alert"
            className="mt-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            Rollback gagal: {rollbackMutation.error?.message}
          </div>
        )}
      </div>
    </div>
  );
}
