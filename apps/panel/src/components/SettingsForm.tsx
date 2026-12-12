import { useEffect, useMemo, useState } from 'react';
import {
  getPath,
  setPath,
  type PriceRule,
  type SettingField,
  type SpinTask,
  type WidgetManifest,
} from '@obs-widgets/core';
import { Button, Card, ColorField, Field, NumberInput, RangeField, Select, Switch, TextArea, TextInput } from './ui';
import { ScheduleEditor } from './ScheduleEditor';
import { TasksEditor } from './TasksEditor';
import { MediaPicker } from './MediaPicker';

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
  roulette: 'Призовая рулетка',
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

type AppearanceSection = {
  title: string;
  keys?: string[];
  prefixes?: string[];
};

const APPEARANCE_SECTIONS: AppearanceSection[] = [
  {
    title: 'Материал',
    keys: ['appearance.material', 'appearance.glass', 'appearance.tinted', 'appearance.tint', 'appearance.gradientTo'],
  },
  {
    title: 'Фон и видео',
    keys: [
      'appearance.background',
      'appearance.backgroundImage',
      'appearance.backgroundImageEnabled',
      'appearance.backgroundImageX',
      'appearance.backgroundImageY',
      'appearance.backgroundImageOpacity',
      'appearance.backgroundImageDim',
      'appearance.backgroundVideo',
      'appearance.backgroundVideoEnabled',
      'appearance.backgroundVideoOpacity',
      'appearance.backgroundVideoDim',
      'appearance.backgroundVideoAlpha',
      'appearance.backgroundVideoLoop',
    ],
  },
  {
    title: 'Форма, тень и обводка',
    keys: [
      'appearance.radius',
      'appearance.shadow',
      'appearance.shadowStrength',
      'appearance.borderWidth',
      'appearance.borderColor',
      'appearance.borderStyle',
      'appearance.borderInterval',
    ],
  },
  { title: 'Цвета и прозрачность', keys: ['appearance.accent', 'appearance.text', 'appearance.contentTransparency'] },
  {
    title: 'Текст',
    keys: [
      'appearance.textFont',
      'appearance.textShadow',
      'appearance.textShadowColor',
      'appearance.textShadowBlur',
      'appearance.textShadowX',
      'appearance.textShadowY',
    ],
  },
  { title: 'Эффекты фона', prefixes: ['appearance.particles.'] },
  {
    title: 'Шкала',
    prefixes: ['appearance.bar.'],
    keys: ['appearance.barOutlineWidth', 'appearance.barOutlineColor', 'appearance.barOutlineEffect'],
  },
  {
    title: 'Цена за минуту',
    keys: [
      'appearance.showPrice',
      'appearance.priceBackground',
      'appearance.priceOpacity',
      'appearance.priceTint',
      'appearance.priceBorderWidth',
      'appearance.priceBorderColor',
      'appearance.priceBorderEffect',
      'appearance.priceBorderInterval',
    ],
  },
  { title: 'Текст таймера', prefixes: ['appearance.timerText.'] },
  { title: 'Изображение награды', keys: ['appearance.imageUrl'] },
];

function sectionMatches(section: AppearanceSection, key: string): boolean {
  return (
    section.keys?.includes(key) === true ||
    section.keys?.includes(key.split('.').at(-1) ?? '') === true ||
    section.prefixes?.some((prefix) => key.startsWith(prefix)) === true
  );
}


export function SettingsForm({
  manifest,
  config,
  saving,
  onSave,
  groups: visibleGroups,
  widgets = [],
  onDraftChange,
  previewPatch,
}: {
  manifest: WidgetManifest;
  config: Record<string, unknown>;
  saving: boolean;
  onSave: (config: Record<string, unknown>) => void | Promise<void>;
  groups?: string[];
  widgets?: Array<{ id: string; name: string; type: string }>;
  onDraftChange?: (config: Record<string, unknown>) => void;
  previewPatch?: { values: Record<string, unknown>; nonce: number };
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => structuredClone(config));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(config));
    setDirty(false);
  }, [config]);

  useEffect(() => {
    if (!previewPatch) return;
    setDraft((current) => {
      const next = structuredClone(current);
      for (const [key, value] of Object.entries(previewPatch.values)) setPath(next, key, value);
      return next;
    });
    setDirty(true);
  }, [previewPatch?.nonce]);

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
    const particleType = String(getPath(draft, 'appearance.particles.type') ?? 'none');
    const sizeMin = Number(getPath(draft, 'appearance.particles.sizeMin') ?? 0);
    const sizeMax = Number(getPath(draft, 'appearance.particles.sizeMax') ?? 0);
    if (particleType !== 'none' && sizeMax < sizeMin) {
      return 'Максимальный размер частиц не может быть меньше минимального.';
    }
    const barFill = String(getPath(draft, 'appearance.bar.fill') ?? 'gradient');
    if (barFill === 'image' && !getPath(draft, 'appearance.bar.image')) {
      return 'Выберите изображение для заливки шкалы.';
    }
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
      if (path === 'appearance.material' && typeof value === 'string' && value !== 'none') {
        setPath(next, 'appearance.background', true);
      }
      return next;
    });
    setDirty(true);
  };

  const isSettingVisible = (field: SettingField): boolean => {
    const material = String(getPath(draft, 'appearance.material') ?? 'none');
    const borderStyle = String(getPath(draft, 'appearance.borderStyle') ?? 'solid');
    const particles = String(getPath(draft, 'appearance.particles.type') ?? 'none');
    const particlePalette = String(getPath(draft, 'appearance.particles.palette') ?? 'custom');
    const barFill = String(getPath(draft, 'appearance.bar.fill') ?? 'gradient');
    const showPrice = Boolean(getPath(draft, 'appearance.showPrice'));
    const showVideo = Boolean(getPath(draft, 'appearance.backgroundVideo'));

    if (field.key === 'appearance.opaque' || field.key === 'appearance.gradient') return false;
    if (field.key === 'appearance.glass') {
      return ['glass', 'frosted', 'neon'].includes(material);
    }
    if (field.key === 'appearance.tinted' || field.key === 'appearance.tint') {
      return material !== 'none';
    }
    if (field.key === 'appearance.gradientTo') {
      return ['gradient', 'metal', 'neon'].includes(material);
    }
    if (
      field.key === 'appearance.backgroundImageEnabled' ||
      field.key === 'appearance.backgroundImageOpacity' ||
      field.key === 'appearance.backgroundImageDim' ||
      field.key === 'appearance.backgroundImageX' ||
      field.key === 'appearance.backgroundImageY'
    ) {
      return Boolean(getPath(draft, 'appearance.backgroundImage'));
    }
    if (
      field.key === 'appearance.backgroundVideoEnabled' ||
      field.key === 'appearance.backgroundVideoOpacity' ||
      field.key === 'appearance.backgroundVideoDim' ||
      field.key === 'appearance.backgroundVideoAlpha' ||
      field.key === 'appearance.backgroundVideoLoop'
    ) {
      return showVideo;
    }
    if (field.key === 'appearance.borderInterval') {
      return borderStyle === 'flicker';
    }
    if (
      field.key === 'appearance.textShadowColor' ||
      field.key === 'appearance.textShadowBlur' ||
      field.key === 'appearance.textShadowX' ||
      field.key === 'appearance.textShadowY'
    ) {
      return Boolean(getPath(draft, 'appearance.textShadow'));
    }
    if (field.key.startsWith('appearance.particles.')) {
      if (field.key === 'appearance.particles.type') return true;
      if (field.key === 'appearance.particles.palette') return particles !== 'none';
      if (
        field.key === 'appearance.particles.color1' ||
        field.key === 'appearance.particles.color2' ||
        field.key === 'appearance.particles.color3'
      ) {
        return particles !== 'none' && particlePalette === 'custom';
      }
      return particles !== 'none';
    }
    if (field.key.startsWith('appearance.bar.')) {
      if (field.key === 'appearance.bar.fill') return true;
      if (field.key === 'appearance.bar.color2') return barFill === 'gradient';
      if (
        field.key === 'appearance.bar.image' ||
        field.key === 'appearance.bar.imageX' ||
        field.key === 'appearance.bar.imageY' ||
        field.key === 'appearance.bar.imageOpacity'
      ) {
        return barFill === 'image';
      }
      return true;
    }
    if (field.key === 'appearance.barOutlineWidth' || field.key === 'appearance.barOutlineColor' || field.key === 'appearance.barOutlineEffect') {
      return Number(getPath(draft, 'appearance.barOutlineWidth') ?? 0) > 0;
    }
    if (
      field.key === 'appearance.priceBackground' ||
      field.key === 'appearance.priceOpacity' ||
      field.key === 'appearance.priceTint' ||
      field.key === 'appearance.priceBorderWidth' ||
      field.key === 'appearance.priceBorderColor' ||
      field.key === 'appearance.priceBorderEffect' ||
      field.key === 'appearance.priceBorderInterval'
    ) {
      if (field.key === 'appearance.priceBorderInterval') {
        return showPrice && getPath(draft, 'appearance.priceBorderEffect') === 'flicker';
      }
      return showPrice;
    }
    return true;
  };

  const renderField = (field: SettingField) => {
    const value = getPath(draft, field.key);

    switch (field.type) {
      case 'number':
        return (
          <Field key={field.key} label={field.label} help={field.help} htmlFor={field.key}>
            <NumberInput
              id={field.key}
              min={field.min}
              max={field.max}
              step={field.step}
              value={Number(value ?? field.default)}
              onChange={(next) => setValue(field.key, next)}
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
      case 'image':
        return (
          <Field key={field.key} label={field.label} help={field.help}>
            <MediaPicker
              value={String(value ?? field.default)}
              onChange={(next) => setValue(field.key, next)}
            />
          </Field>
        );
      case 'media':
        return (
          <Field key={field.key} label={field.label} help={field.help}>
            <MediaPicker
              kind="video"
              value={String(value ?? field.default)}
              onChange={(next) => setValue(field.key, next)}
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
        {groups.map(([group, fields]) => {
          const visibleFields = fields.filter(isSettingVisible);
          if (visibleFields.length === 0) return null;
          return (
          <Card key={group} className={`settings-section settings-section-${group}`}>
            <div className="settings-section-head">
              <div>
                <h2 className="card-title">{GROUP_TITLES[group] ?? group}</h2>
                {group === 'appearance' ? (
                  <p className="muted">Настройки оформления применяются в превью сразу.</p>
                ) : null}
              </div>
              <span className="settings-section-count">{visibleFields.length}</span>
            </div>
            {group === 'appearance' ? (
              <div className="design-setting-sections">
                {APPEARANCE_SECTIONS.map((section, index) => {
                  const sectionFields = visibleFields.filter((field) =>
                    sectionMatches(section, field.key),
                  );
                  if (sectionFields.length === 0) return null;
                  const order = section.keys ?? [];
                  const sorted = [...sectionFields].sort((a, b) => {
                    const ai = order.indexOf(a.key);
                    const bi = order.indexOf(b.key);
                    if (ai === -1 && bi === -1) return 0;
                    if (ai === -1) return 1;
                    if (bi === -1) return -1;
                    return ai - bi;
                  });
                  return (
                    <details
                      className="design-setting-section"
                      key={section.title}
                      open={index === 0}
                    >
                      <summary>
                        <span>{section.title}</span>
                        <i>{sectionFields.length}</i>
                      </summary>
                      <div className="form-grid">{sorted.map(renderField)}</div>
                    </details>
                  );
                })}
                {visibleFields.some(
                  (field) => !APPEARANCE_SECTIONS.some((section) => sectionMatches(section, field.key)),
                ) ? (
                  <details className="design-setting-section">
                    <summary>
                      <span>Эффекты и дополнительные параметры</span>
                      <i>
                        {
                          visibleFields.filter(
                            (field) =>
                              !APPEARANCE_SECTIONS.some((section) =>
                                sectionMatches(section, field.key),
                              ),
                          ).length
                        }
                      </i>
                    </summary>
                    <div className="form-grid">
                      {visibleFields
                        .filter(
                          (field) =>
                            !APPEARANCE_SECTIONS.some((section) =>
                              sectionMatches(section, field.key),
                            ),
                        )
                        .map(renderField)}
                    </div>
                  </details>
                ) : null}
              </div>
            ) : (
              <div className="form-grid">{visibleFields.map(renderField)}</div>
            )}
          </Card>
          );
        })}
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
