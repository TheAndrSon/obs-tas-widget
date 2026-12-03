import { Plus, Trash2 } from 'lucide-react';
import type { PriceRule, PriceRuleKind, PriceRuleOp } from '@obs-widgets/core';
import { Button, IconButton, Select, TextInput } from './ui';

const DAYS = [
  { value: 1, label: 'Пн' },
  { value: 2, label: 'Вт' },
  { value: 3, label: 'Ср' },
  { value: 4, label: 'Чт' },
  { value: 5, label: 'Пт' },
  { value: 6, label: 'Сб' },
  { value: 0, label: 'Вс' },
];

const OPS: Array<{ value: PriceRuleOp; label: string }> = [
  { value: 'add', label: 'Прибавить ₽' },
  { value: 'percent', label: 'Прибавить %' },
  { value: 'set', label: 'Установить цену' },
];

function localDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function newRule(kind: PriceRuleKind): PriceRule {
  const id = crypto.randomUUID();
  if (kind === 'once') {
    const date = new Date();
    date.setMinutes(date.getMinutes() + 60);
    return { id, kind, when: localDateTime(date), op: 'add', value: 10 };
  }
  if (kind === 'weekly') {
    return { id, kind, at: '10:00', days: [6, 0], op: 'percent', value: 20 };
  }
  return { id, kind, at: '12:00', op: 'add', value: 10 };
}

export function ScheduleEditor({
  value,
  onChange,
}: {
  value: PriceRule[];
  onChange: (rules: PriceRule[]) => void;
}) {
  const rules = Array.isArray(value) ? value : [];

  const update = (id: string, patch: Partial<PriceRule>) => {
    onChange(rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  };

  const remove = (id: string) => {
    onChange(rules.filter((rule) => rule.id !== id));
  };

  const toggleDay = (rule: PriceRule, day: number) => {
    const days = new Set(rule.days ?? []);
    if (days.has(day)) days.delete(day);
    else days.add(day);
    update(rule.id, { days: [...days].sort() });
  };

  return (
    <div className="schedule">
      {rules.length === 0 ? (
        <p className="field-help">Правил пока нет — цена меняется только вручную.</p>
      ) : null}

      {rules.map((rule) => (
        <div className="rule" key={rule.id}>
          <div className="rule-top">
            <Select
              value={rule.kind}
              aria-label="Тип правила"
              onChange={(event) => update(rule.id, { kind: event.target.value as PriceRuleKind })}
            >
              <option value="once">Разово</option>
              <option value="daily">Каждый день</option>
              <option value="weekly">По дням недели</option>
            </Select>
            <IconButton label="Удалить правило" onClick={() => remove(rule.id)}>
              <Trash2 size={16} />
            </IconButton>
          </div>

          <div className="rule-grid">
            {rule.kind === 'once' ? (
              <label className="rule-cell">
                <span>Дата и время</span>
                <TextInput
                  type="datetime-local"
                  value={rule.when ?? ''}
                  onChange={(event) => update(rule.id, { when: event.target.value })}
                />
              </label>
            ) : (
              <label className="rule-cell">
                <span>Время</span>
                <TextInput
                  type="time"
                  value={rule.at ?? '12:00'}
                  onChange={(event) => update(rule.id, { at: event.target.value })}
                />
              </label>
            )}

            <label className="rule-cell">
              <span>Операция</span>
              <Select
                value={rule.op}
                onChange={(event) => update(rule.id, { op: event.target.value as PriceRuleOp })}
              >
                {OPS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </Select>
            </label>

            <label className="rule-cell">
              <span>Значение</span>
              <TextInput
                type="number"
                min={0}
                step={1}
                value={rule.value}
                onChange={(event) => update(rule.id, { value: Number(event.target.value) })}
              />
            </label>
          </div>

          {rule.kind === 'weekly' ? (
            <div className="days">
              {DAYS.map((day) => (
                <button
                  key={day.value}
                  type="button"
                  className={`day ${(rule.days ?? []).includes(day.value) ? 'on' : ''}`}
                  onClick={() => toggleDay(rule, day.value)}
                >
                  {day.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}

      <div className="schedule-add">
        <Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...rules, newRule('once')])}>
          Разово
        </Button>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...rules, newRule('daily')])}>
          Каждый день
        </Button>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...rules, newRule('weekly')])}>
          По дням
        </Button>
      </div>
    </div>
  );
}
