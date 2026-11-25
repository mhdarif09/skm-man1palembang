import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ClipboardList, Star, Users } from 'lucide-react';
import { getActiveSurvey } from '../services/survey';
import { getPublicDashboardSummary } from '../services/dashboard';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, LoadingState } from '../components/ui/States';
import { formatDate, formatScore, formatNumber } from '../lib/format';
import { cn } from '../lib/cn';
import { PageHeader } from '../components/ui/PageHeader';

/**
 * Landing page — identity, active survey, CTA, and public summary.
 * All public endpoints; aggregates only.
 */
export default function HomePage() {
  const surveyQuery = useQuery({
    queryKey: ['survey', 'active'],
    queryFn: getActiveSurvey,
    retry: false,
  });
  const summaryQuery = useQuery({
    queryKey: ['public', 'dashboard', 'summary'],
    queryFn: getPublicDashboardSummary,
    retry: false,
  });

  const survey = surveyQuery.data;
  const summary = summaryQuery.data;

  return (
    <div className="container-page py-8">
      <PageHeader
        title="Survei Kepuasan Masyarakat MAN 1 Palembang"
        description="Isi survei kepuasan pelayanan di MAN 1 Palembang — jawaban Anda bersifat anonim dan hanya digunakan untuk evaluasi layanan."
        actions={
          survey ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Link to="/survei">
                <Button>
                  <ClipboardList aria-hidden="true" className="size-4" />
                  Isi survei
                </Button>
              </Link>
              <Link to="/dashboard">
                <Button variant="secondary">
                  Lihat dashboard <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
              </Link>
            </div>
          ) : undefined
        }
      />

      {surveyQuery.isLoading && <LoadingState />}
      {surveyQuery.isError && (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="Belum ada survei aktif"
            description="Belum ada periode survei yang dibuka. Silakan cek kembali nanti."
          />
        </Card>
      )}

      {survey && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile
              label="Periode survei"
              value={survey.period.code}
              hint={`${formatDate(survey.period.startsAt)} – ${formatDate(survey.period.endsAt)}`}
            />
            <StatTile
              label="Jumlah elemen"
              value={survey.questionnaire?.elements?.length ?? 0}
              icon={<CalendarDays aria-hidden="true" className="size-4" />}
            />
            <StatTile
              label="Total soal"
              value={survey.questionnaire?.elements?.flatMap((e) => e.questions).length ?? 0}
              icon={<Star aria-hidden="true" className="size-4" />}
            />
            <StatTile
              label="Responden"
              value={formatNumber(summary?.respondentCount ?? 0)}
              icon={<Users aria-hidden="true" className="size-4" />}
            />
          </div>

          <Card className="mt-6">
            <CardBody>
              <div className="flex items-start gap-3">
                <Badge tone="success" className="mt-0.5">
                  Sedang aktif
                </Badge>
                <div>
                  <h2 className="text-base font-semibold text-ink">{survey.period.name}</h2>
                  {survey.period.description && (
                    <p className="mt-0.5 text-sm text-muted">{survey.period.description}</p>
                  )}
                  <p className="mt-2 text-sm text-muted">
                    Mulai {formatDate(survey.period.startsAt)} – Selesai{' '}
                    {formatDate(survey.period.endsAt)}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/survei">
                  <Button>
                    <ClipboardList aria-hidden="true" className="size-4" />
                    Isi survei sekarang
                  </Button>
                </Link>
                <Link to="/dashboard">
                  <Button variant="secondary">Lihat dashboard survei</Button>
                </Link>
              </div>
            </CardBody>
          </Card>
        </>
      )}

      {summary && (
        <Card className="mt-6">
          <CardBody>
            <h2 className="text-sm font-semibold text-ink">Ringkasan survei</h2>
            {summary.period && (
              <p className="mt-1 text-sm text-muted">Periode {summary.period.code}</p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatTile label="Responden" value={formatNumber(summary.respondentCount)} />
              <StatTile label="Rata-rata nilai" value={formatScore(summary.averageScore)} />
              <Link to="/dashboard">
                <StatTile label="Lihat dashboard publik" value="Tersedia" />
              </Link>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function StatTile({ label, value, hint, icon, className }) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-1.5 rounded-lg border border-line bg-white px-4 py-4 shadow-card',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        {icon && <span className="text-muted">{icon}</span>}
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      </div>
      <p className="mt-1.5 text-lg font-semibold tabular-nums text-ink">{value ?? '—'}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}
