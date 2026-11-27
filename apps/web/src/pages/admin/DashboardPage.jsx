import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  History,
  NotebookPen,
  TrendingUp,
  Users,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDate, formatDateTime, formatNumber, formatScore } from '../../lib/format';
import { getPublicDashboardSummary } from '../../services/dashboard';
import { listPeriods } from '../../services/periods';
import { listResponses } from '../../services/responses';
import { listAuditLogs } from '../../services/admin';

const STATUS_TONE = { DRAFT: 'warning', ACTIVE: 'success', CLOSED: 'neutral' };
const STATUS_LABEL = { DRAFT: 'Draf', ACTIVE: 'Aktif', CLOSED: 'Selesai' };

/** Admin overview — real aggregates plus the latest operational activity. */
export default function DashboardPage() {
  const summaryQuery = useQuery({
    queryKey: ['public', 'dashboard', 'summary'],
    queryFn: getPublicDashboardSummary,
    retry: false,
  });
  const periodsQuery = useQuery({
    queryKey: ['admin', 'dashboard', 'periods'],
    queryFn: () => listPeriods({ page: 1, pageSize: 1 }),
  });
  const activePeriodQuery = useQuery({
    queryKey: ['admin', 'dashboard', 'active-period'],
    queryFn: () => listPeriods({ page: 1, pageSize: 1, status: 'ACTIVE' }),
  });
  const responsesQuery = useQuery({
    queryKey: ['admin', 'dashboard', 'responses'],
    queryFn: () => listResponses({ page: 1, pageSize: 5 }),
  });
  const auditQuery = useQuery({
    queryKey: ['admin', 'dashboard', 'audit'],
    queryFn: () => listAuditLogs({ page: 1, pageSize: 5 }),
  });

  const summary = summaryQuery.data?.data;
  const responses = responsesQuery.data?.data ?? [];
  const logs = auditQuery.data?.data ?? [];
  const activePeriod = activePeriodQuery.data?.data?.[0];

  return (
    <div>
      <PageHeader
        title="Dashboard Admin"
        description="Ringkasan operasional survei, respons terbaru, dan aktivitas petugas."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Users}
          label="Total Responden"
          value={summaryQuery.isLoading ? '…' : formatNumber(summary?.respondentCount ?? 0)}
          hint="Periode aktif"
        />
        <Metric
          icon={TrendingUp}
          label="Rata-rata Skor"
          value={
            summaryQuery.isLoading
              ? '…'
              : summary?.averageScore != null
                ? formatScore(summary.averageScore)
                : '—'
          }
          hint="Deskriptif, bukan IKM resmi"
        />
        <Metric
          icon={CalendarRange}
          label="Periode Survei"
          value={periodsQuery.isLoading ? '…' : formatNumber(periodsQuery.data?.meta?.total ?? 0)}
          hint={
            activePeriodQuery.isLoading
              ? 'Memuat periode aktif…'
              : activePeriod
                ? `Aktif: ${activePeriod.code}`
                : 'Tidak ada periode aktif'
          }
        />
        <Metric
          icon={History}
          label="Log Aktivitas"
          value={auditQuery.isLoading ? '…' : formatNumber(auditQuery.data?.meta?.total ?? 0)}
          hint="Tercatat di log audit"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader
            title="Respons Terbaru"
            description="Lima respons terakhir yang masuk."
            actions={
              <Link
                to="/admin/respons"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Lihat semua
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            }
          />
          {responsesQuery.isLoading ? (
            <LoadingState />
          ) : responsesQuery.isError ? (
            <ErrorState
              description={responsesQuery.error.message}
              onRetry={() => responsesQuery.refetch()}
            />
          ) : responses.length === 0 ? (
            <EmptyState icon={ClipboardList} title="Belum ada respons" />
          ) : (
            <Table>
              <thead>
                <TR>
                  <TH>Referensi</TH>
                  <TH>Periode</TH>
                  <TH>Waktu</TH>
                  <TH className="text-right">Jawaban</TH>
                </TR>
              </thead>
              <tbody>
                {responses.map((r) => (
                  <TR key={r.id}>
                    <TD className="font-medium">{r.submissionRef}</TD>
                    <TD>
                      <Badge tone="neutral">{r.period?.code}</Badge>
                    </TD>
                    <TD className="whitespace-nowrap text-muted">
                      {formatDateTime(r.submittedAt)}
                    </TD>
                    <TD className="text-right tabular-nums">{r.answerCount}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader
              title="Periode Aktif"
              actions={
                <Link
                  to="/admin/periode"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Kelola
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              }
            />
            <CardBody>
              {activePeriodQuery.isLoading ? (
                <p className="text-sm text-muted">Memuat periode…</p>
              ) : activePeriod ? (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_TONE[activePeriod.status] ?? 'neutral'}>
                      {STATUS_LABEL[activePeriod.status] ?? activePeriod.status}
                    </Badge>
                    <span className="font-medium text-ink">{activePeriod.code}</span>
                  </div>
                  <p className="break-words text-ink">{activePeriod.name}</p>
                  <dl className="space-y-2 border-t border-line pt-3 text-muted">
                    <div className="flex items-center justify-between gap-3">
                      <dt>Mulai</dt>
                      <dd className="text-right font-medium text-ink">
                        {formatDate(activePeriod.startsAt)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt>Selesai</dt>
                      <dd className="text-right font-medium text-ink">
                        {formatDate(activePeriod.endsAt)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  Belum ada periode aktif. Aktifkan periode agar survei dapat diisi publik.
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Aksi Cepat" />
            <CardBody>
              <div className="grid grid-cols-2 gap-2">
                <QuickLink to="/admin/impor" icon={FileSpreadsheet} label="Impor Excel" />
                <QuickLink to="/admin/kuesioner" icon={NotebookPen} label="Kuesioner" />
                <QuickLink to="/admin/respons" icon={ClipboardList} label="Respons" />
                <QuickLink to="/dashboard" icon={TrendingUp} label="Dashboard Publik" />
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="mt-6 min-w-0">
        <CardHeader
          title="Aktivitas Terbaru"
          description="Jejak aktivitas administratif terakhir."
          actions={
            <Link
              to="/admin/audit"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Log audit
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          }
        />
        {auditQuery.isLoading ? (
          <LoadingState />
        ) : auditQuery.isError ? (
          <ErrorState
            description={auditQuery.error.message}
            onRetry={() => auditQuery.refetch()}
          />
        ) : logs.length === 0 ? (
          <EmptyState icon={History} title="Belum ada aktivitas" />
        ) : (
          <CardBody>
            <ul className="divide-y divide-line">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-ink">{log.action}</p>
                    <p className="break-words text-xs text-muted">
                      {log.user?.username ?? 'Sistem'}
                      {log.entityType ? ` · ${log.entityType}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">
                    {formatDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        )}
      </Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value, hint }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <span className="rounded-lg bg-soft p-2 text-primary">
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <p className="mt-3 break-words text-2xl font-semibold tabular-nums text-ink sm:text-3xl">
        {value}
      </p>
      {hint && <p className="mt-1 break-words text-xs text-muted">{hint}</p>}
    </div>
  );
}

function QuickLink({ to, icon: Icon, label }) {
  return (
    <Link
      to={to}
      className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink hover:border-accent hover:text-primary"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 break-words">{label}</span>
    </Link>
  );
}
