import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ClipboardList, Table2 } from 'lucide-react';
import {
  getPublicDashboardSummary,
  getPublicDashboardTrends,
  getPublicDashboardElements,
  getPublicDashboardPeriods,
} from '../services/dashboard';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody } from '../components/ui/Card';
import { StatCard } from '../components/ui/StatCard';
import { Table, TH, TD, TR } from '../components/ui/Table';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { formatDate, formatScore, formatNumber } from '../lib/format';

/**
 * Public dashboard — summary + trends + per-element averages + completed periods.
 * All aggregates only (no PII).
 */
export default function DashboardPage() {
  const summaryQuery = useQuery({
    queryKey: ['public', 'dashboard', 'summary'],
    queryFn: getPublicDashboardSummary,
    retry: false,
  });
  const trendsQuery = useQuery({
    queryKey: ['public', 'dashboard', 'trends'],
    queryFn: getPublicDashboardTrends,
    retry: false,
    enabled: !!summaryQuery.data?.data?.period,
  });
  const elementsQuery = useQuery({
    queryKey: ['public', 'dashboard', 'elements'],
    queryFn: getPublicDashboardElements,
    retry: false,
    enabled: !!summaryQuery.data?.data?.period,
  });
  const periodsQuery = useQuery({
    queryKey: ['public', 'dashboard', 'periods'],
    queryFn: getPublicDashboardPeriods,
    retry: false,
  });

  const summary = summaryQuery.data?.data ?? null;
  const trends = trendsQuery.data?.data;
  const elements = elementsQuery.data?.data?.elements ?? [];
  const periods = periodsQuery.data?.data?.periods ?? [];

  return (
    <div>
      <PageHeader
        title="Dashboard Publik"
        description="Ringkasan survei kepuasan masyarakat — hanya agregat. Tidak ada data pribadi."
      />

      {summaryQuery.isLoading && <LoadingState />}

      {summaryQuery.isError && (
        <Card>
          {summaryQuery.error?.status === 404 ? (
            <EmptyState
              icon={Table2}
              title="Belum ada survei aktif"
              description="Belum ada periode survei yang dibuka. Silakan cek kembali nanti."
            />
          ) : (
            <ErrorState
              description={summaryQuery.error?.message}
              onRetry={() => summaryQuery.refetch()}
            />
          )}
        </Card>
      )}

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Responden" value={formatNumber(summary.respondentCount)} />
          <StatCard label="Rata-rata nilai" value={formatScore(summary.averageScore)} />
          <StatCard label="Survei aktif" value={summary.period?.code ?? '—'} />
          <StatCard
            label="Periode berlaku"
            value={summary.period ? formatDate(summary.period.startsAt) : '—'}
          />
        </div>
      )}

      {summary?.period && trends && (
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardBody>
              <h2 className="text-sm font-semibold text-ink">Respons per bulan</h2>
              <Table className="mt-3">
                <thead>
                  <TR>
                    <TH>Bulan</TH>
                    <TH className="text-right">Responden</TH>
                  </TR>
                </thead>
                <tbody>
                  {(trends.month ?? []).map((m) => (
                    <TR key={m.label}>
                      <TD>{m.label}</TD>
                      <TD className="text-right">{m.count}</TD>
                    </TR>
                  ))}
                  {trends.month.length === 0 && (
                    <TR>
                      <TD colSpan={2} className="text-muted">
                        Belum ada respons.
                      </TD>
                    </TR>
                  )}
                </tbody>
              </Table>
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="text-sm font-semibold text-ink">Respons per hari</h2>
              <Table className="mt-3">
                <thead>
                  <TR>
                    <TH>Tanggal</TH>
                    <TH className="text-right">Responden</TH>
                  </TR>
                </thead>
                <tbody>
                  {(trends.day ?? []).map((d) => (
                    <TR key={d.label}>
                      <TD>{d.label}</TD>
                      <TD className="text-right">{d.count}</TD>
                    </TR>
                  ))}
                  {trends.day.length === 0 && (
                    <TR>
                      <TD colSpan={2} className="text-muted">
                        Belum ada respons.
                      </TD>
                    </TR>
                  )}
                </tbody>
              </Table>
            </CardBody>
          </Card>
        </div>
      )}

      {summary?.period && (
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardBody>
              <h2 className="text-sm font-semibold text-ink">Rata-rata nilai per elemen</h2>
              {elementsQuery.isLoading && <LoadingState />}
              {elementsQuery.isError && <ErrorState description={elementsQuery.error?.message} />}
              {elements.length > 0 && (
                <Table className="mt-3">
                  <thead>
                    <TR>
                      <TH>Elemen</TH>
                      <TH className="text-right">Rata-rata</TH>
                      <TH className="text-right">Responden</TH>
                    </TR>
                  </thead>
                  <tbody>
                    {elements.map((el) => (
                      <TR key={el.element?.id}>
                        <TD>
                          {el.element?.name}{' '}
                          <span className="text-xs text-muted">[{el.element?.code}]</span>
                        </TD>
                        <TD className="text-right">{formatScore(el.averageScore)}</TD>
                        <TD className="text-right">{el.responseCount}</TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
              {elements.length === 0 && !elementsQuery.isLoading && !elementsQuery.isError && (
                <EmptyState icon={ClipboardList} title="Belum ada data elemen" />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-ink">Periode survei sebelumnya</h2>
                <Link to="/survei" className="text-xs font-medium text-primary hover:underline">
                  Isi survei
                </Link>
              </div>
              {periodsQuery.isLoading && <LoadingState />}
              {periods.length === 0 && !periodsQuery.isLoading && !periodsQuery.isError && (
                <EmptyState icon={Table2} title="Tidak ada survei sebelumnya" />
              )}
              {periods.length > 0 && (
                <Table className="mt-3">
                  <thead>
                    <TR>
                      <TH>Periode</TH>
                      <TH>Tanggal selesai</TH>
                      <TH className="text-right">Responden</TH>
                    </TR>
                  </thead>
                  <tbody>
                    {periods.map((p) => (
                      <TR key={p.id}>
                        <TD className="font-medium">{p.name}</TD>
                        <TD className="text-muted">{formatDate(p.endsAt)}</TD>
                        <TD className="text-right">{p.responseCount}</TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
