import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';

/**
 * Phase 9: public dashboard endpoints — aggregate-only summaries.
 * No auth, rate-limited, no PII.
 */

let app;

beforeAll(async () => {
  app = await buildApp();
});

afterAll(async () => {
  await app.close();
});

describe('public dashboard', () => {
  it('GET /public/dashboard/summary — totals + descriptive averages', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/dashboard/summary' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.respondentCount).toBeGreaterThanOrEqual(0);
    expect(data.averageScore === null || typeof data.averageScore === 'number').toBe(true);
    if (data.period) {
      expect(data.period.id).toBeTruthy();
      expect(data.period.code).toBeTruthy();
    }
  });

  it('GET /public/dashboard/trends — monthly + daily counts', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/dashboard/trends' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(Array.isArray(data.month)).toBe(true);
    expect(Array.isArray(data.day)).toBe(true);
    for (const m of data.month) {
      expect(m.label).toMatch(/^\d{4}-\d{2}$/);
      expect(m.count).toBeGreaterThanOrEqual(1);
    }
  });

  it('GET /public/dashboard/elements — per-element averages', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/dashboard/elements' });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json().data.elements)).toBe(true);
  });

  it('GET /public/dashboard/periods — completed periods', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/dashboard/periods' });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json().data.periods)).toBe(true);
  });

  it('GET /public/dashboard/questions — per-question distribution', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/dashboard/questions' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(Array.isArray(data.questions)).toBe(true);
    for (const q of data.questions) {
      expect(q.id).toBeTruthy();
      expect(typeof q.total).toBe('number');
      expect(Array.isArray(q.options)).toBe(true);
    }
  });
});
