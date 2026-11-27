import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, ClipboardCheck, ShieldCheck, Users } from 'lucide-react';
import { getActiveSurvey } from '../services/survey';
import { getPublicDashboardSummary } from '../services/dashboard';
import { formatDate, formatNumber, formatScore } from '../lib/format';

export default function HomePage() {
  const surveyQuery = useQuery({ queryKey: ['survey', 'active'], queryFn: getActiveSurvey, retry: false });
  const summaryQuery = useQuery({ queryKey: ['public', 'dashboard', 'summary'], queryFn: getPublicDashboardSummary, retry: false });

  const survey = surveyQuery.data?.data;
  const summary = summaryQuery.data?.data;
  const hasSurvey = !!survey;

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line bg-gradient-to-br from-primary via-primary-2 to-emerald-700 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.16),transparent_35%),radial-gradient(circle_at_80%_0%,rgba(167,243,208,0.18),transparent_30%)]" />
        <div className="container-page relative py-14 sm:py-20">
          <p className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium tracking-wide text-emerald-50">
            MAN 1 Palembang
          </p>
          <h1 className="mt-5 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Survei Kepuasan Masyarakat
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-emerald-50/90 sm:text-base">
            Sampaikan penilaian Anda terhadap layanan MAN 1 Palembang. Respons Anda membantu evaluasi dan peningkatan kualitas layanan.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {hasSurvey ? (
              <Link
                to="/survei"
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-white px-5 py-3 text-sm font-semibold text-primary hover:bg-emerald-50 sm:w-auto"
              >
                <ClipboardCheck aria-hidden="true" className="size-4" />
                Isi Survei
              </Link>
            ) : (
              <span className="inline-flex w-full items-center justify-center rounded-md border border-white/20 bg-white/10 px-5 py-3 text-sm font-medium text-white/90 sm:w-auto">
                Survei belum tersedia
              </span>
            )}
            <Link
              to="/dashboard"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-white/25 bg-transparent px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 sm:w-auto"
            >
              <BarChart3 aria-hidden="true" className="size-4" />
              Lihat Dashboard
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="container-page -mt-8 relative z-10">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <InfoCard icon={Users} label="Responden" value={formatNumber(summary?.respondentCount ?? 0)} hint="Pada periode aktif" />
          <InfoCard icon={BarChart3} label="Rata-rata Skor" value={summary?.averageScore != null ? formatScore(summary.averageScore) : '—'} hint="Deskriptif" />
          <InfoCard icon={ClipboardCheck} label="Status Survei" value={hasSurvey ? 'Aktif' : 'Tidak aktif'} hint={hasSurvey ? survey.period?.code : 'Belum ada periode aktif'} />
          <InfoCard icon={ShieldCheck} label="Privasi" value="Anonim" hint="Hanya agregat yang dipublikasi" />
        </div>
      </section>

      <section className="container-page py-12 sm:py-16">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-line bg-white p-6 shadow-card sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-2">Tentang Survei</p>
            <h2 className="mt-3 text-2xl font-semibold text-ink">Penilaian Anda penting bagi layanan madrasah</h2>
            <p className="mt-4 text-sm leading-7 text-muted">
              Survei Kepuasan Masyarakat (SKM) ini digunakan untuk mengumpulkan masukan terhadap layanan MAN 1 Palembang. Data yang ditampilkan ke publik hanya berupa agregat, tanpa identitas pribadi responden.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <MiniPoint title="Anonim" text="Tidak mengumpulkan data pribadi responden." />
              <MiniPoint title="Deskriptif" text="Dashboard publik menampilkan ringkasan agregat." />
              <MiniPoint title="Transparan" text="Hasil digunakan untuk evaluasi layanan." />
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-2">Periode Aktif</p>
            {surveyQuery.isLoading ? (
              <p className="mt-4 text-sm text-muted">Memuat informasi survei…</p>
            ) : hasSurvey ? (
              <>
                <h2 className="mt-3 text-xl font-semibold text-ink">{survey.period.name}</h2>
                <p className="mt-2 text-sm text-muted">{survey.period.code}</p>
                <dl className="mt-6 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-4 border-b border-line pb-3">
                    <dt className="shrink-0 text-muted">Mulai</dt>
                    <dd className="text-right font-medium text-ink">
                      {formatDate(survey.period.startsAt)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-b border-line pb-3">
                    <dt className="shrink-0 text-muted">Selesai</dt>
                    <dd className="text-right font-medium text-ink">
                      {formatDate(survey.period.endsAt)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="shrink-0 text-muted">Responden</dt>
                    <dd className="text-right font-medium text-ink">
                      {formatNumber(summary?.respondentCount ?? 0)}
                    </dd>
                  </div>
                </dl>
                <Link
                  to="/survei"
                  className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-2"
                >
                  Isi Survei Sekarang <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </>
            ) : (
              <>
                <h2 className="mt-3 text-xl font-semibold text-ink">Belum ada survei aktif</h2>
                <p className="mt-3 text-sm leading-7 text-muted">
                  Saat ini belum ada periode survei yang dibuka. Dashboard publik tetap dapat dilihat jika ada data agregat.
                </p>
                <Link
                  to="/dashboard"
                  className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-2"
                >
                  Buka Dashboard <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function InfoCard({ icon: Icon, label, value, hint }) {
  return (
    <div className="rounded-xl border border-line bg-white p-5 shadow-card">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-soft p-2 text-primary">
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      </div>
      <p className="mt-4 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function MiniPoint({ title, text }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{text}</p>
    </div>
  );
}