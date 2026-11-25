import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { listAuditLogs } from '../../services/admin';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Table, TH, TD, TR } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Field';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

/** Actions that deserve a colored pill; everything else stays neutral. */
const ACTION_TONES = {
  AUTH_LOGIN: 'success',
  AUTH_LOGIN_FAILED: 'danger',
  AUTH_LOGOUT: 'neutral',
  USER_CREATE: 'info',
  USER_UPDATE: 'info',
  IMPORT_COMMIT: 'warning',
  IMPORT_ROLLBACK: 'danger',
  PERIOD_ACTIVATE: 'info',
  PERIOD_CLOSE: 'warning',
  CALCULATION_RUN: 'info',
  EXPORT: 'info',
};

const PAGE_SIZE = 20;

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const query = useQuery({
    queryKey: ['admin', 'audit', { page, action, entityType, from, to }],
    queryFn: () =>
      listAuditLogs({
        page,
        pageSize: PAGE_SIZE,
        action: action || undefined,
        entityType: entityType || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
  });

  const rows = query.data?.data ?? [];
  const meta = query.data?.meta;

  function resetPage() {
    setPage(1);
  }

  return (
    <div>
      <PageHeader
        title="Log Audit"
        description="Jejak aktivitas administratif: login, perubahan data, impor, dan ekspor."
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          type="search"
          placeholder="Filter aksi (mis. AUTH_LOGIN)"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            resetPage();
          }}
          aria-label="Filter aksi"
        />
        <Input
          type="search"
          placeholder="Filter entitas (mis. User)"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            resetPage();
          }}
          aria-label="Filter jenis entitas"
        />
        <Input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            resetPage();
          }}
          aria-label="Dari tanggal"
        />
        <Input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            resetPage();
          }}
          aria-label="Sampai tanggal"
        />
      </div>

      <Card>
        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState description={query.error.message} onRetry={() => query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={History}
            title="Tidak ada log"
            description="Tidak ada aktivitas yang cocok dengan filter Anda."
          />
        ) : (
          <>
            <Table>
              <thead>
                <TR>
                  <TH>Waktu</TH>
                  <TH>Aksi</TH>
                  <TH>Petugas</TH>
                  <TH>Entitas</TH>
                  <TH>Alamat IP</TH>
                </TR>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-muted">{formatDateTime(r.createdAt)}</TD>
                    <TD>
                      <Badge tone={ACTION_TONES[r.action] ?? 'neutral'}>{r.action}</Badge>
                    </TD>
                    <TD>{r.user ? r.user.username : <span className="text-muted">—</span>}</TD>
                    <TD>
                      {r.entityType ? (
                        <>
                          <span className="font-medium">{r.entityType}</span>
                          {r.entityId && (
                            <span className="ml-1 break-all font-mono text-xs text-muted">
                              {r.entityId}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap font-mono text-xs text-muted">
                      {r.ip ?? '—'}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={meta} onPageChange={setPage} disabled={query.isFetching} />
          </>
        )}
      </Card>
    </div>
  );
}
