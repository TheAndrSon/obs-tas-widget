import { useEffect, useMemo, useState } from 'react';
import {
  getPath,
  setPath,
  type PriceRule,
  type SettingField,
  type SpinTask,
  type WidgetManifest,
} from '@obs-widgets/core';
import { Button, Card, ColorField, Field, RangeField, Select, Switch, TextArea, TextInput } from './ui';
import { ScheduleEditor } from './ScheduleEditor';
import { TasksEditor } from './TasksEditor';

const GROUP_TITLES: Record<string, string> = {
  source: 'Источник',
  donations: 'Донаты',
  label: 'Подпись',
  timer: 'Таймер',
  price: 'Цена и расписание',
  goal: 'Полоска донатов',
  prize: 'Призовая полоска',
  mode: 'Режим колеса',
  format: 'Формат прокрутки',
  roulette: 'Рулетка',
  wheel: 'Оформление колеса',
  spin: 'Прокрут',
  tasks: 'Задания',
  queue: 'Очередь',
  appearance: 'Оформление',
  messages: 'Сообщения',
  sources: 'Источники',
};

const GROUP_ORDER = [
  'source',
  'donations',
  'label',
  'timer',
  'price',
  'goal',
  'prize',
  'mode',
  'format',
  'roulette',
  'wheel',
  'spin',
  'tasks',
  'queue',
  'appearance',
  'messages',
  'sources',
];

export function SettingsForm({
  manifest,
  config,
  saving,
  onSave,
  groups: visibleGroups,
  widgets = [],
  onDraftChange,
}: {
  manifest: WidgetManifest;
  config: Record<string, unknown>;
  saving: boolean;
  onSave: (config: Record<string, unknown>) => void | Promise<void>;
  groups?: string[];
  widgets?: Array<{ id: string; name: string; type: string }>;
  onDraftChange?: (config: Record<string, unknown>) => void;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => structuredClone(config));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(config));
    setDirty(false);
  }, [config]);

  useEffect(() => {
    if (dirty) onDraftChange?.(draft);
  }, [draft, dirty]);

  const groups = useMemo(() => {
    const map = new Map<string, SettingField[]>();
    for (const field of manifest.settings) {
      const group = field.key.split('.')[0] ?? 'other';
      if (visibleGroups && !visibleGroups.includes(group)) continue;
      const list = map.get(group) ?? [];
      list.push(field);
      map.set(group, list);
    }
    return [...map.entries()].sort(
      ([a], [b]) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99),
    );
  }, [manifest.settings, visibleGroups]);

  const validationMessage = useMemo(() => {
    if (manifest.id !== 'prize-bar') return '';
    const interval = Number(getPath(draft, 'prize.interval') ?? 0);
    const max = Number(getPath(draft, 'prize.max') ?? 0);
    if (Number.isFinite(interval) && Number.isFinite(max) && interval > max) {
      return 'Интервал сегмента не может быть больше шкалы полоски.';
    }
    return '';
  }, [draft, manifest.id]);

  const setValue = (path: string, value: unknown) => {
    setDraft((current) => {
      const next = structuredClone(current);
      setPath(next, path, value);
      return next;
    });
    setDirty(true);
  };

  const renderField = (field: SettingField) => {
    const value = getPath(draft, field.key);

    switch (field.type) {
      case 'number':
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <TextInput
              id={field.key}
              type="number"
              min={field.min}
              max={field.max}
              step={field.step}
              value={Number(value ?? field.default)}
              onChange={(event) => setValue(field.key, Number(event.target.value))}
            />
          </Field>
        );
      case 'text':
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <TextInput
              id={field.key}
              value={String(value ?? field.default)}
              placeholder={field.placeholder}
              onChange={(event) => setValue(field.key, event.target.value)}
            />
          </Field>
        );
      case 'textarea':
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <TextArea
              id={field.key}
              rows={field.rows ?? 3}
              value={String(value ?? field.default)}
              placeholder={field.placeholder}
              onChange={(event) => setValue(field.key, event.target.value)}
            />
          </Field>
        );
      case 'select':
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <Select
              id={field.key}
              value={String(value ?? field.default)}
              onChange={(event) => setValue(field.key, event.target.value)}
            >
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        );
      case 'segmented':
        return (
          <Field key={field.key} label={field.label} help={field.help}>
            <div className="segmented segmented-accent" role="group" aria-label={field.label}>
              {field.options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={String(value ?? field.default) === option.value ? 'on' : ''}
                  onClick={() => setValue(field.key, option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </Field>
        );
      case 'toggle':
        return (
          <div key={field.key} className="field field-toggle">
            <Switch
              label={field.label}
              help={field.help}
              checked={value === undefined ? field.default : Boolean(value)}
              onChange={(next) => setValue(field.key, next)}
            />
          </div>
        );
      case 'range':
        return (
          <RangeField
            key={field.key}
            label={field.label}
            help={field.help}
            min={field.min}
            max={field.max}
            step={field.step}
            value={Number(value ?? field.default)}
            onChange={(next) => setValue(field.key, next)}
          />
        );
      case 'color':
        return (
          <ColorField
            key={field.key}
            label={field.label}
            help={field.help}
            value={String(value ?? field.default)}
            onChange={(next) => setValue(field.key, next)}
          />
        );
      case 'schedule':
        return (
          <div key={field.key} className="field field-wide">
            <span className="field-label">{field.label}</span>
            <ScheduleEditor
              value={((value as PriceRule[] | undefined) ?? field.default) as PriceRule[]}
              onChange={(rules) => setValue(field.key, rules)}
            />
            {field.help ? <p className="field-help">{field.help}</p> : null}
          </div>
        );
      case 'widget': {
        const options = widgets.filter(
          (widget) => !field.accepts || field.accepts.includes(widget.type),
        );
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <Select
              id={field.key}
              value={String(value ?? field.default)}
              onChange={(event) => setValue(field.key, event.target.value)}
            >
              <option value="">Не выбран</option>
              {options.map((widget) => (
                <option key={widget.id} value={widget.id}>
                  {widget.name}
                </option>
              ))}
            </Select>
          </Field>
        );
      }
      case 'tasks':
        return (
          <div key={field.key} className="field field-wide">
            <span className="field-label">{field.label}</span>
            <TasksEditor
              value={(value as SpinTask[] | undefined) ?? field.default}
              onChange={(tasks) => setValue(field.key, tasks)}
            />
            {field.help ? <p className="field-help">{field.help}</p> : null}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <form
      className="settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(draft);
      }}
      onKeyDown={(event) => {
        const tag = (event.target as HTMLElement).tagName;
        if (event.key === 'Enter' && tag !== 'BUTTON' && tag !== 'TEXTAREA') {
          event.preventDefault();
        }
      }}
    >
      <div className="settings-stack">
        {groups.map(([group, fields]) => (
          <Card key={group}>
            <h2 className="card-title">{GROUP_TITLES[group] ?? group}</h2>
            <div className="form-grid">{fields.map(renderField)}</div>
          </Card>
        ))}
      </div>

      <div className="form-actions">
        <span className={`save-hint ${dirty ? 'visible' : ''}`}>
          {validationMessage || (dirty ? 'Есть несохранённые изменения' : 'Всё сохранено')}
        </span>
        <Button type="submit" variant="primary" loading={saving} disabled={!dirty || Boolean(validationMessage)}>
          Сохранить
        </Button>
      </div>
    </form>
  );
}
