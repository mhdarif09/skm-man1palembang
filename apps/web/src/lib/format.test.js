import { describe, it, expect } from 'vitest';
import { cn } from '../lib/cn';
import { formatDate, formatNumber, formatPercent, formatScore } from '../lib/format';

describe('cn', () => {
  it('merges class names and resolves Tailwind conflicts', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
    const disabled = false;
    expect(cn('text-sm', disabled && 'text-lg', 'font-medium')).toBe('text-sm font-medium');
  });
});

describe('formatters (id-ID)', () => {
  it('formats numbers with Indonesian grouping', () => {
    expect(formatNumber(1234567)).toBe('1.234.567');
    expect(formatNumber(0)).toBe('0');
  });

  it('returns an em dash for missing values', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatDate(null)).toBe('—');
    expect(formatPercent(null)).toBe('—');
    expect(formatScore(undefined)).toBe('—');
  });

  it('formats percentages and scores with fixed precision', () => {
    expect(formatPercent(87.456)).toBe('87.5%');
    expect(formatScore(88.31)).toBe('88.31');
  });

  it('formats a date in Indonesian locale', () => {
    const out = formatDate('2026-01-27T10:15:31Z');
    expect(out).toMatch(/\d{4}/);
    expect(out).not.toBe('—');
  });
});
