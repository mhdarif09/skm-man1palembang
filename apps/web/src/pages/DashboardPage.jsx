import { useQuery } from '@tanstack/react-query';
import { BarChart3, CalendarDays, MessageSquareText, TrendingUp, Users } from 'lucide-react';
import {
  getPublicDashboardSummary,
  getPublicDashboardTrends,
  getPublicDashboardElements,
  getPublicDashboardQuestions,
  getPublicDashboardPeriods,
} from '../services/dashboard';
import { formatDate, formatNumber, formatScore } from '../lib/format';
import { cn } from '../lib/cn';

function usePublicDashboard() {
  const summary = useQuery({ queryKey: ['public', 'dashboard', 'summary'], queryFn: getPublicDashboardSummary, retry: false });
  const trends = useQuery({ queryKey: ['public', 'dashboard', 'trends'], queryFn: getPublicDashboardTrends, retry: false });
  const elements = useQuery({ queryKey: ['public', 'dashboard', 'elements'], queryFn: getPublicDashboardElements, retry: false });
  const questions = useQuery({ queryKey: ['public', 'dashboard', 'questions'], queryFn: getPublicDashboardQuestions, retry: false });
  const periods = useQuery({ queryKey: ['public', 'dashboard', 'periods'], queryFn: getPublicDashboardPeriods, retry: false });
  return { summary, trends, elements, questions, periods };
}

// ── Helpers ────────────────────────────────────────────────────────────────

const LABEL_STYLES = [
  { match: /sangat puas|sangat baik|sangat setuju/i, bar: 'bg-primary', dot: 'bg-primary' },
  { match: /^puas$|^baik$|^setuju$|cukup/i, bar: 'bg-emerald-400', dot: 'bg-emerald-400' },
  { match: /kurang/i, bar: 'bg-amber-400', dot: 'bg-amber-400' },
  { match: /tidak puas|tidak baik|tidak setuju/i, bar: 'bg-rose-400', dot: 'bg-rose-400' },
];

function styleFor(label, index) {
  const hit = LABEL_STYLES.find((s) => s.match.test(label));
  if (hit) return hit;
  const fallback = [
    { bar: 'bg-primary', dot: 'bg-primary' },
    { bar: 'bg-emerald-400', dot: 'bg-emerald-400' },
    { bar: 'bg-amber-400', dot: 'bg-amber-400' },
    { bar: 'bg-rose-400', dot: 'bg-rose-400' },
  ];
  return fallback[index % fallback.length];
}

function optionOrder(question) {
  return [...(question.options ?? [])].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

/** Aggregate option counts across all choice questions (by label). */
function aggregateOptions(questions) {
  const map = new Map();
  for (const q of questions) {
    if (q.type === 'TEXT') continue;
    for (const o of q.options ?? []) {
      const key = o.label;
      map.set(key, (map.get(key) ?? 0) + o.count);
    }
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

function satisfactionStats(questions) {
  let satisfied = 0;
  let dissatisfied = 0;
  let total = 0;
  for (const q of questions) {
    if (q.type === 'TEXT') continue;
    for (const o of q.options ?? []) {
      total += o.count;
      if (/tidak/i.test(o.label)) dissatisfied += o.count;
      else if (/puas|baik|setuju/i.test(o.label)) satisfied += o.count;
    }
  }
  return {
    total,
    satisfied,
    dissatisfied,
    percent: total > 0 ? Math.round((satisfied / total) * 1000) / 10 : null,
  };
}

/** % of the highest-score option per question per month. */
function topOptionPercent(question, month) {
  const data = (question.months ?? []).find((m) => m.month === month);
  if (!data || data.total === 0) return null;
  const top = optionOrder(question)[0];
  if (!top) return null;
  const found = data.options.find((o) => o.label === top.label);
  return found ? (found.count / data.total) * 100 : null;
}

function monthLabel(month) {
  const [y, m] = month.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${names[Number(m) - 1] ?? m} ${y.slice(2)}`;
}

// ── Small UI pieces ────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <span className="rounded-lg bg-soft p-2 text-primary">
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <p className="mt-3 break-words text-2xl font-semibold tabular-nums text-ink sm:text-3xl">
        {value ?? '—'}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Section({ title, description, children, className }) {
  return (
    <section className={cn('min-w-0 rounded-xl border border-line bg-white p-4 shadow-card sm:p-6', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold text-ink">{title}</h2>
          {description && <p className="mt-1 break-words text-sm text-muted">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function StackedBar({ options, total }) {
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
      {options.map((o, i) => {
        const pct = total > 0 ? (o.count / total) * 100 : 0;
        return (
          <div
            key={o.id || o.label}
            className={cn('h-full first:rounded-l-full last:rounded-r-full', styleFor(o.label, i).bar)}
            style={{ width: `${pct}%` }}
            title={`${o.label}: ${o.count} (${pct.toFixed(1)}%)`}
          />
        );
      })}
    </div>
  );
}

function AspectRow({ question }) {
  const opts = optionOrder(question);
  const total = question.total || opts.reduce((s, o) => s + o.count, 0);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-ink" title={question.label}>
          {question.label}
        </p>
        <p className="shrink-0 text-xs text-muted">{question.total} responden</p>
      </div>
      <StackedBar options={opts} total={total} />
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {opts.map((o, i) => (
          <span key={o.id || o.label} className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span className={cn('size-2 rounded-full', styleFor(o.label, i).dot)} />
            {o.label} {total > 0 ? `${((o.count / total) * 100).toFixed(1)}%` : '0%'}
          </span>
        ))}
      </div>
    </div>
  );
}

function Donut({ data, centerValue, centerLabel }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const segments = data.reduce((acc, d) => {
    const dash = total > 0 ? (d.count / total) * circumference : 0;
    const prev = acc.length > 0 ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
    acc.push({ d, dash, offset: prev });
    return acc;
  }, []);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-center">
      <div className="relative size-44 shrink-0">
        <svg viewBox="0 0 160 160" className="size-44 -rotate-90" role="img" aria-label="Proporsi jawaban">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="22" />
          {segments.map(({ d, dash, offset }, i) => (
            <circle
              key={d.label}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={['#14532d', '#34d399', '#fbbf24', '#fb7185'][i % 4]}
              strokeWidth="22"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums text-ink">{centerValue}</span>
          <span className="text-[11px] text-muted">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full space-y-2 sm:max-w-52">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex items-center gap-2 text-muted">
              <span
                className="size-2.5 rounded-full"
                style={{ background: ['#14532d', '#34d399', '#fbbf24', '#fb7185'][i % 4] }}
              />
              {d.label}
            </span>
            <span className="tabular-nums text-ink">
              {d.count} <span className="text-muted">({total > 0 ? ((d.count / total) * 100).toFixed(1) : 0}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MonthBars({ months, questions }) {
  // Aggregate option counts per month across choice questions.
  const optionLabels = [...new Set(questions.flatMap((q) => (q.type === 'TEXT' ? [] : (q.options ?? []).map((o) => o.label))))];
  const rows = months.map((month) => {
    const counts = optionLabels.map((label) => {
      let c = 0;
      for (const q of questions) {
        if (q.type === 'TEXT') continue;
        const m = (q.months ?? []).find((x) => x.month === month);
        const o = m?.options.find((x) => x.label === label);
        c += o?.count ?? 0;
      }
      return { label, count: c };
    });
    return { month, counts, total: counts.reduce((s, c) => s + c.count, 0) };
  });
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div>
      <div className="flex items-end gap-4 overflow-x-auto pb-2">
        {rows.map((r) => {
          // Square-root scale keeps low-volume months visible without hiding the peak.
          const barHeight = Math.sqrt(r.total / max) * 100;
          return (
            <div key={r.month} className="flex min-w-16 flex-1 flex-col items-center gap-2">
              <span className="text-xs tabular-nums text-muted">{r.total}</span>
              <div className="flex h-40 w-full max-w-16 flex-col-reverse justify-start overflow-hidden rounded-t-lg bg-slate-100">
                {r.counts.map((c, i) => {
                  const h = r.total > 0 ? (c.count / r.total) * barHeight : 0;
                  return (
                    <div
                      key={c.label}
                      className={cn('w-full shrink-0', styleFor(c.label, i).bar)}
                      style={{ height: `${h}%` }}
                      title={`${c.label}: ${c.count}`}
                    />
                  );
                })}
              </div>
              <span className="text-[11px] text-muted">{monthLabel(r.month)}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {optionLabels.map((label, i) => (
          <span key={label} className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span className={cn('size-2 rounded-full', styleFor(label, i).dot)} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function heatClass(pct) {
  if (pct == null) return 'bg-slate-50 text-slate-400';
  if (pct >= 90) return 'bg-primary text-white';
  if (pct >= 75) return 'bg-emerald-500 text-white';
  if (pct >= 60) return 'bg-emerald-300 text-emerald-950';
  if (pct >= 40) return 'bg-emerald-100 text-emerald-900';
  return 'bg-rose-100 text-rose-900';
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { summary, trends, elements, questions, periods } = usePublicDashboard();
  const s = summary.data?.data;
  const qs = questions.data?.data?.questions ?? [];
  const months = questions.data?.data?.months ?? [];
  const trend = trends.data?.data;
  const els = elements.data?.data?.elements ?? [];
  const periodList = periods.data?.data?.periods ?? [];
  const sat = satisfactionStats(qs);
  const aggregate = aggregateOptions(qs);
  const loading = summary.isLoading;
  const err = summary.error;
  const topOption = qs.find((q) => q.type !== 'TEXT') ? optionOrder(qs.find((q) => q.type !== 'TEXT'))[0] : null;

  return (
    <div className="bg-surface">
      {/* Hero */}
      <section className="border-b border-line bg-gradient-to-br from-primary via-primary-2 to-emerald-700 text-white">
        <div className="container-page py-10 sm:py-14">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-100/80">Dashboard Publik</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Survei Kepuasan Masyarakat (SKM)
          </h1>
          <p className="mt-2 text-lg text-emerald-50/90">MAN 1 Palembang</p>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-emerald-50/85">
            Ringkasan agregat respons survei. Data pribadi responden tidak ditampilkan.
          </p>
          {s?.period && (
            <div className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs text-white/90">
              <CalendarDays aria-hidden="true" className="size-4" />
              <span>Periode aktif: <span className="font-medium text-white">{s.period.name || s.period.code}</span></span>
              <span className="text-white/40">•</span>
              <span>{formatDate(s.period.startsAt)} – {formatDate(s.period.endsAt)}</span>
            </div>
          )}
        </div>
      </section>

      <div className="container-page py-8 sm:py-10">
        {loading && (
          <div className="rounded-xl border border-line bg-white px-6 py-10 text-center text-sm text-muted shadow-card">
            Memuat dashboard…
          </div>
        )}
        {err && !loading && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-6 py-5 text-sm text-red-700">
            Gagal memuat dashboard. {err.message}
          </div>
        )}

        {!loading && !err && (
          <>
            {/* KPI */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard icon={Users} label="Total Responden" value={formatNumber(s?.respondentCount ?? 0)} hint="Respons masuk periode aktif" />
              <StatCard icon={TrendingUp} label="Rata-rata Skor" value={s?.averageScore != null ? formatScore(s.averageScore) : '—'} hint="Skala jawaban, deskriptif" />
              <StatCard icon={BarChart3} label="Tingkat Kepuasan" value={sat.percent != null ? `${sat.percent}%` : '—'} hint="Sangat Puas + Puas" />
              <StatCard icon={MessageSquareText} label="Jawaban Tidak Puas" value={formatNumber(sat.dissatisfied)} hint="Dari seluruh jawaban pilihan" />
            </div>

            {/* Distribution + donut */}
            <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Section title="Distribusi Jawaban per Aspek" description="Perbandingan jawaban tiap butir soal pada periode aktif.">
                <div className="mt-5 space-y-5">
                  {qs.filter((q) => q.type !== 'TEXT').length === 0 && (
                    <p className="text-sm text-muted">Belum ada jawaban pilihan.</p>
                  )}
                  {qs.filter((q) => q.type !== 'TEXT').map((q) => (
                    <AspectRow key={q.id} question={q} />
                  ))}
                </div>
              </Section>

              <Section title="Proporsi Seluruh Jawaban" description="Akumulasi seluruh jawaban pilihan.">
                <div className="mt-6">
                  {aggregate.length > 0 ? (
                    <Donut
                      data={aggregate}
                      centerValue={sat.percent != null ? `${sat.percent}%` : '—'}
                      centerLabel="kepuasan"
                    />
                  ) : (
                    <p className="text-sm text-muted">Belum ada data.</p>
                  )}
                </div>
              </Section>
            </div>

            {/* Monthly distribution + heat table */}
            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Section title="Distribusi Jawaban per Bulan" description="Jumlah jawaban pilihan menurut bulan.">
                <div className="mt-5">
                  {months.length > 0 ? (
                    <MonthBars months={months} questions={qs} />
                  ) : (
                    <p className="text-sm text-muted">Belum ada data bulanan.</p>
                  )}
                </div>
              </Section>

              <Section
                title={`Persentase ${topOption?.label ?? 'Jawaban Tertinggi'}: Aspek × Bulan`}
                description="Persentase jawaban tertinggi per butir soal setiap bulan."
              >
                <div className="mt-5 overflow-x-auto">
                  {months.length === 0 ? (
                    <p className="text-sm text-muted">Belum ada data.</p>
                  ) : (
                    <table className="w-full min-w-[30rem] border-separate border-spacing-1 text-sm">
                      <thead>
                        <tr>
                          <th className="px-2 py-1 text-left text-xs font-semibold uppercase tracking-wide text-muted">Aspek</th>
                          {months.map((m) => (
                            <th key={m} className="px-2 py-1 text-center text-xs font-semibold uppercase tracking-wide text-muted">
                              {monthLabel(m)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {qs.filter((q) => q.type !== 'TEXT').map((q) => (
                          <tr key={q.id}>
                            <td className="max-w-40 truncate px-2 py-1.5 text-ink sm:max-w-52" title={q.label}>
                              {q.label}
                            </td>
                            {months.map((m) => {
                              const pct = topOptionPercent(q, m);
                              return (
                                <td key={m} className="p-0 text-center">
                                  <span className={cn('block rounded px-2 py-1.5 text-xs font-medium tabular-nums', heatClass(pct))}>
                                    {pct != null ? `${pct.toFixed(1)}%` : '—'}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </Section>
            </div>

            {/* Secondary info */}
            <div className="mt-6 grid gap-6 xl:grid-cols-3">
              <Section title="Rata-rata per Elemen" description="Agregat deskriptif, bukan IKM resmi.">
                <div className="mt-4 space-y-3">
                  {els.length === 0 && <p className="text-sm text-muted">Belum ada data.</p>}
                  {els.map((el) => (
                    <div key={el.element?.id || el.element?.code} className="rounded-lg border border-line bg-surface px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium text-ink">{el.element?.name}</p>
                        <p className="text-sm font-semibold tabular-nums text-primary">{formatScore(el.averageScore)}</p>
                      </div>
                      <p className="mt-1 text-xs text-muted">{el.responseCount} responden</p>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Respons per Bulan" description="Jumlah respons masuk.">
                <div className="mt-4 space-y-2">
                  {(trend?.month ?? []).length === 0 && <p className="text-sm text-muted">Belum ada data tren.</p>}
                  {(trend?.month ?? []).map((m) => (
                    <div key={m.label} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted">{monthLabel(m.label)}</span>
                      <span className="font-medium tabular-nums text-ink">{m.count}</span>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Periode Selesai" description="Riwayat periode survei.">
                <div className="mt-4 space-y-2">
                  {periodList.length === 0 && <p className="text-sm text-muted">Belum ada periode selesai.</p>}
                  {periodList.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-ink">{p.name}</p>
                        <p className="text-xs text-muted">{formatDate(p.endsAt)}</p>
                      </div>
                      <span className="text-sm tabular-nums text-muted">{p.responseCount}</span>
                    </div>
                  ))}
                </div>
              </Section>
            </div>

            <p className="mt-8 text-center text-xs text-muted">
              Data ditampilkan sebagai agregat anonim. Nilai bersifat deskriptif internal, bukan IKM resmi kecuali ada konfigurasi resmi tervalidasi.
            </p>
          </>
        )}
      </div>
    </div>
  );
}