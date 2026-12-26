import { prisma } from '../../database/prisma.js';

/**
 * Public dashboard aggregates — descriptive only, no PII, no personal data.
 * Consumed by /dashboard (public landing-style summary of the active survey).
 */

function monthKey(date) {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

function dayKey(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Totals + descriptive averages for the active period. */
export async function publicDashboardSummary() {
  const period = await prisma.surveyPeriod.findFirst({
    where: { status: 'ACTIVE' },
    select: { id: true, code: true, name: true, startsAt: true, endsAt: true },
  });
  if (!period) {
    return { period: null, respondentCount: 0, averageScore: null, scoreCount: 0 };
  }

  const answers = await prisma.responseAnswer.findMany({
    where: { response: { periodId: period.id } },
    select: { score: true },
  });
  const scores = answers.map((a) => a.score).filter((s) => s !== null && s !== undefined);
  const sum = scores.reduce((acc, s) => acc + s, 0);

  return {
    period,
    respondentCount: await prisma.response.count({ where: { periodId: period.id } }),
    averageScore: scores.length > 0 ? +(sum / scores.length).toFixed(2) : null,
    scoreCount: scores.length,
  };
}

/** Monthly + daily response counts for the active period. */
export async function publicDashboardTrends() {
  const period = await prisma.surveyPeriod.findFirst({
    where: { status: 'ACTIVE' },
    select: { id: true },
  });
  const periodId = period?.id ?? null;
  if (!periodId) return { periodId: null, month: [], day: [] };

  const responses = await prisma.response.findMany({
    where: { periodId },
    orderBy: { submittedAt: 'asc' },
    select: { submittedAt: true },
  });

  const byMonth = new Map();
  const byDay = new Map();
  for (const r of responses) {
    const { year, month } = monthKey(r.submittedAt);
    const mk = `${year}-${String(month).padStart(2, '0')}`;
    byMonth.set(mk, (byMonth.get(mk) ?? 0) + 1);
    const dk = dayKey(r.submittedAt);
    byDay.set(dk, (byDay.get(dk) ?? 0) + 1);
  }

  return {
    periodId,
    month: [...byMonth.entries()].map(([label, count]) => ({ label, count })),
    day: [...byDay.entries()].map(([label, count]) => ({ label, count })),
  };
}

/** Per-element averages across all responses in the active period. */
export async function publicDashboardElements() {
  const rows = await prisma.responseAnswer.findMany({
    where: { response: { period: { status: 'ACTIVE' } } },
    select: {
      score: true,
      response: { select: { id: true } },
      question: { select: { id: true, element: { select: { id: true, code: true, name: true } } } },
    },
  });

  const perElement = new Map(); // elementId → { element, responses: Set, scores: [] }
  for (const row of rows) {
    const element = row.question?.element;
    if (!element) continue;
    let entry = perElement.get(element.id);
    if (!entry) {
      entry = { element, responses: new Set(), scores: [] };
      perElement.set(element.id, entry);
    }
    if (row.response) entry.responses.add(row.response.id);
    if (row.score !== null && row.score !== undefined) entry.scores.push(row.score);
  }

  return {
    elements: [...perElement.values()].map((entry) => ({
      element: entry.element,
      responseCount: entry.responses.size,
      averageScore:
        entry.scores.length > 0
          ? +(entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length).toFixed(2)
          : null,
    })),
  };
}

/** Completed periods list. */
export async function publicDashboardPeriods() {
  const periods = await prisma.surveyPeriod.findMany({
    where: { status: 'CLOSED' },
    orderBy: { endsAt: 'desc' },
    select: { id: true, code: true, name: true, startsAt: true, endsAt: true, _count: true },
  });
  return {
    periods: periods.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      responseCount: p._count.responses,
    })),
  };
}

/** Per-question answer distribution for the active period (aggregates only). */
export async function publicDashboardQuestions() {
  const period = await prisma.surveyPeriod.findFirst({
    where: { status: 'ACTIVE' },
    select: { id: true, questionnaireVersionId: true },
  });
  if (!period) return { periodId: null, questions: [] };

  const questions = await prisma.question.findMany({
    where: {
      element: { questionnaireVersionId: period.questionnaireVersionId },
      isArchived: false,
    },
    orderBy: [{ element: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    select: {
      id: true,
      code: true,
      label: true,
      type: true,
      direction: true,
      element: { select: { id: true, code: true, name: true } },
      answerOptions: {
        orderBy: { sortOrder: 'asc' },
        select: { id: true, label: true, score: true },
      },
    },
  });

  const answers = await prisma.responseAnswer.findMany({
    where: { response: { periodId: period.id } },
    select: {
      questionId: true,
      answerOptionId: true,
      textValue: true,
      response: { select: { submittedAt: true } },
    },
  });

  const monthSet = new Set();
  const byQuestion = new Map();
  for (const a of answers) {
    const d = a.response?.submittedAt ?? null;
    const month = d
      ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
      : null;
    if (month) monthSet.add(month);

    let entry = byQuestion.get(a.questionId);
    if (!entry) {
      entry = { total: 0, options: new Map(), textCount: 0, months: new Map() };
      byQuestion.set(a.questionId, entry);
    }
    entry.total += 1;
    if (a.answerOptionId)
      entry.options.set(a.answerOptionId, (entry.options.get(a.answerOptionId) ?? 0) + 1);
    if (a.textValue) entry.textCount += 1;

    if (month) {
      let m = entry.months.get(month);
      if (!m) {
        m = { total: 0, options: new Map() };
        entry.months.set(month, m);
      }
      m.total += 1;
      if (a.answerOptionId)
        m.options.set(a.answerOptionId, (m.options.get(a.answerOptionId) ?? 0) + 1);
    }
  }

  const months = [...monthSet].sort();

  return {
    periodId: period.id,
    months,
    questions: questions.map((q) => {
      const stat = byQuestion.get(q.id) ?? {
        total: 0,
        options: new Map(),
        textCount: 0,
        months: new Map(),
      };
      return {
        id: q.id,
        code: q.code,
        label: q.label,
        type: q.type,
        direction: q.direction,
        element: q.element,
        total: stat.total,
        options: q.answerOptions.map((o) => ({
          id: o.id,
          label: o.label,
          score: o.score,
          count: stat.options.get(o.id) ?? 0,
        })),
        months: months.map((month) => {
          const m = stat.months.get(month) ?? { total: 0, options: new Map() };
          return {
            month,
            total: m.total,
            options: q.answerOptions.map((o) => ({
              id: o.id,
              label: o.label,
              count: m.options.get(o.id) ?? 0,
            })),
          };
        }),
        textCount: stat.textCount,
      };
    }),
  };
}
