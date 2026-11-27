import { getRequest } from './api';

// ── Public dashboard (aggregates only — no PII, no admin fields) ───────────

export async function getPublicDashboardSummary() {
  return getRequest('/public/dashboard/summary');
}

export async function getPublicDashboardTrends() {
  return getRequest('/public/dashboard/trends');
}

export async function getPublicDashboardElements() {
  return getRequest('/public/dashboard/elements');
}

export async function getPublicDashboardPeriods() {
  return getRequest('/public/dashboard/periods');
}

export async function getPublicDashboardQuestions() {
  return getRequest('/public/dashboard/questions');
}
