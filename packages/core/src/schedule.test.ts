import { describe, expect, it } from 'vitest';
import { applySchedule } from './schedule.js';
import type { PriceRule } from './types.js';

const tz = 'Europe/Moscow';

function daily(overrides: Partial<PriceRule> = {}): PriceRule {
  return { id: 'daily', kind: 'daily', at: '12:00', op: 'add', value: 10, ...overrides };
}

function at(iso: string): Date {
  return new Date(iso);
}

describe('applySchedule', () => {
  it('срабатывает один раз в день после указанного времени', () => {
    const rule = daily();
    const first = applySchedule({
      price: 50,
      rules: [rule],
      lastRuns: {},
      now: at('2026-12-04T12:01:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(first.price).toBe(60);
    expect(first.lastRuns.daily).toBe('2026-12-04');

    const second = applySchedule({
      price: first.price,
      rules: [rule],
      lastRuns: first.lastRuns,
      now: at('2026-12-04T18:00:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(second.price).toBe(60);
    expect(second.changes).toHaveLength(0);
  });

  it('не срабатывает до указанного времени', () => {
    const result = applySchedule({
      price: 50,
      rules: [daily()],
      lastRuns: {},
      now: at('2026-12-04T11:59:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(result.price).toBe(50);
  });

  it('догоняет пропущенные дни при catchUp', () => {
    const result = applySchedule({
      price: 50,
      rules: [daily()],
      lastRuns: { daily: '2026-12-01' },
      now: at('2026-12-04T13:00:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(result.price).toBe(80);
    expect(result.changes[0]?.occurrences).toBe(3);
  });

  it('для weekly считает только выбранные дни', () => {
    const rule = daily({ id: 'weekend', kind: 'weekly', days: [6, 0], at: '10:00', value: 20, op: 'percent' });
    const result = applySchedule({
      price: 100,
      rules: [rule],
      lastRuns: { weekend: '2026-12-05' },
      now: at('2026-12-06T11:00:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(result.price).toBe(120);
  });

  it('разовое правило срабатывает один раз', () => {
    const rule: PriceRule = {
      id: 'ny',
      kind: 'once',
      when: '2027-01-01T00:00',
      op: 'set',
      value: 100,
    };
    const first = applySchedule({
      price: 50,
      rules: [rule],
      lastRuns: {},
      now: at('2027-01-01T00:00:01+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(first.price).toBe(100);

    const second = applySchedule({
      price: first.price,
      rules: [rule],
      lastRuns: first.lastRuns,
      now: at('2027-01-02T00:00:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: true,
    });
    expect(second.price).toBe(100);
    expect(second.changes).toHaveLength(0);
  });

  it('уважает выключенное расписание', () => {
    const result = applySchedule({
      price: 50,
      rules: [daily()],
      lastRuns: {},
      now: at('2026-12-04T13:00:00+03:00'),
      timeZone: tz,
      catchUp: true,
      enabled: false,
    });
    expect(result.price).toBe(50);
  });
});
