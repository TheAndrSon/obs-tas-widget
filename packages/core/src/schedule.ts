import type { PriceRule } from './types.js';

export type ScheduleChange = { ruleId: string; occurrences: number };

export type ScheduleResult = {
  price: number;
  lastRuns: Record<string, string>;
  changes: ScheduleChange[];
};

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
  key: string;
};

const pad2 = (value: number) => String(value).padStart(2, '0');

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, hour, minute, weekday, key: `${year}-${pad2(month)}-${pad2(day)}` };
}

function atMinutes(at?: string): number {
  if (!at) return 0;
  const [hours, minutes] = at.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function applyOp(price: number, op: PriceRule['op'], value: number): number {
  if (op === 'add') return price + value;
  if (op === 'percent') return price * (1 + value / 100);
  return value;
}

function keyToUtc(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

function addDaysKey(key: string, days: number): string {
  const date = new Date(keyToUtc(key) + days * 86_400_000);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function countOccurrences(rule: PriceRule, fromKey: string, toKey: string, includeToday: boolean): number {
  if (fromKey >= toKey && includeToday) return rule.kind === 'daily' ? 1 : 0;
  let count = 0;
  let cursor = addDaysKey(fromKey, 1);
  while (cursor <= toKey && count <= 366) {
    if (cursor === toKey && !includeToday) break;
    const weekday = new Date(keyToUtc(cursor)).getUTCDay();
    if (rule.kind === 'daily' || (rule.kind === 'weekly' && (rule.days ?? []).includes(weekday))) {
      count += 1;
    }
    cursor = addDaysKey(cursor, 1);
  }
  return count;
}

function ruleOrder(rule: PriceRule): number {
  if (rule.kind === 'once' && rule.when) {
    const time = rule.when.split('T')[1] ?? '00:00';
    return atMinutes(time);
  }
  return atMinutes(rule.at);
}

/**
 * Применяет правила расписания к текущей цене.
 * Чистая функция: не трогает внешнее состояние, возвращает новую цену и отметки срабатываний.
 */
export function applySchedule(input: {
  price: number;
  rules: PriceRule[];
  lastRuns: Record<string, string>;
  now: Date;
  timeZone: string;
  catchUp: boolean;
  enabled: boolean;
}): ScheduleResult {
  const { price, rules, lastRuns, now, timeZone, catchUp, enabled } = input;
  if (!enabled || rules.length === 0) {
    return { price, lastRuns, changes: [] };
  }

  const local = zonedParts(now, timeZone);
  const nowMinutes = local.hour * 60 + local.minute;
  let nextPrice = price;
  const nextRuns = { ...lastRuns };
  const changes: ScheduleChange[] = [];

  const ordered = [...rules].sort((a, b) => ruleOrder(a) - ruleOrder(b));

  for (const rule of ordered) {
    if (rule.kind === 'once') {
      if (nextRuns[rule.id] || !rule.when) continue;
      const when = new Date(rule.when);
      if (Number.isNaN(when.getTime()) || now.getTime() < when.getTime()) continue;
      nextPrice = applyOp(nextPrice, rule.op, rule.value);
      nextRuns[rule.id] = 'once';
      changes.push({ ruleId: rule.id, occurrences: 1 });
      continue;
    }

    const dueToday =
      rule.kind === 'daily' || (rule.kind === 'weekly' && (rule.days ?? []).includes(local.weekday));
    if (!dueToday) continue;

    const timePassed = nowMinutes >= atMinutes(rule.at);
    const last = nextRuns[rule.id];
    let occurrences = 0;

    if (!last) {
      occurrences = timePassed ? 1 : 0;
    } else if (last === local.key || last === 'once') {
      occurrences = 0;
    } else if (catchUp) {
      occurrences = countOccurrences(rule, last, local.key, timePassed);
    } else {
      occurrences = timePassed ? 1 : 0;
    }

    if (occurrences > 0) {
      for (let index = 0; index < occurrences; index += 1) {
        nextPrice = applyOp(nextPrice, rule.op, rule.value);
      }
      nextRuns[rule.id] = timePassed ? local.key : addDaysKey(local.key, -1);
      changes.push({ ruleId: rule.id, occurrences });
    }
  }

  return {
    price: Math.max(0, Math.round(nextPrice * 100) / 100),
    lastRuns: nextRuns,
    changes,
  };
}
