import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseManifest, type SettingField, type WidgetManifest } from '@obs-widgets/core';

/**
 * Общие настройки оформления, которые доступны всем виджетам.
 * Держим их в одном месте, чтобы не дублировать десятки полей в каждом widget.json.
 */
const COMMON_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.backgroundImageEnabled',
    type: 'toggle',
    label: 'Показывать фоновое изображение',
    default: true,
    help: 'Выключение фона виджета не скрывает изображение — для него отдельный переключатель.',
  },
  {
    key: 'appearance.backgroundImageX',
    type: 'range',
    label: 'Изображение: положение по горизонтали, %',
    default: 50,
    min: 0,
    max: 100,
    step: 1,
  },
  {
    key: 'appearance.backgroundImageY',
    type: 'range',
    label: 'Изображение: положение по вертикали, %',
    default: 50,
    min: 0,
    max: 100,
    step: 1,
  },
  {
    key: 'appearance.backgroundImageDim',
    type: 'range',
    label: 'Затемнение изображения',
    default: 0,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.shadow',
    type: 'toggle',
    label: 'Тень виджета',
    default: false,
    help: 'Мягкая внешняя тень. По умолчанию выключена.',
  },
  {
    key: 'appearance.shadowStrength',
    type: 'range',
    label: 'Сила тени',
    default: 0.45,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.borderStyle',
    type: 'select',
    label: 'Стиль обводки',
    default: 'solid',
    options: [
      { value: 'solid', label: 'Обычная' },
      { value: 'neon', label: 'Неоновое свечение' },
    ],
  },
  {
    key: 'appearance.borderFlicker',
    type: 'toggle',
    label: 'Мерцание неона',
    default: false,
    help: 'Случайные короткие мерцания с интервалом 3–15 минут.',
  },
  {
    key: 'appearance.contentTransparency',
    type: 'range',
    label: 'Прозрачность основных элементов',
    default: 0,
    min: 0,
    max: 1,
    step: 0.05,
    help: '0 — полностью непрозрачные полоски, таймер, заголовки и текст.',
  },
];

function withCommonAppearance(manifest: WidgetManifest): WidgetManifest {
  const keys = new Set(manifest.settings.map((field) => field.key));
  const extra = [...COMMON_APPEARANCE];
  if (['donate-timer', 'goal-bar', 'prize-bar'].includes(manifest.id)) {
    extra.push(
      {
        key: 'appearance.barOutlineWidth',
        type: 'range',
        label: 'Обводка шкалы',
        default: 0,
        min: 0,
        max: 6,
        step: 0.5,
        help: 'Рисуется снаружи шкалы и не уменьшает её содержимое.',
      },
      {
        key: 'appearance.barOutlineColor',
        type: 'color',
        label: 'Цвет обводки шкалы',
        default: 'rgba(255, 255, 255, 0.28)',
      },
    );
  }
  const missing = extra.filter((field) => !keys.has(field.key));
  const settings = manifest.settings.map((field) =>
    field.key === 'appearance.background'
      ? { ...field, help: 'Выключить — исчезнет только подложка виджета; фоновое изображение останется.' }
      : field,
  );
  if (missing.length === 0 && settings.every((field, index) => field === manifest.settings[index])) {
    return manifest;
  }
  return { ...manifest, settings: [...settings, ...missing] };
}

export async function loadManifests(widgetsDir: string): Promise<Map<string, WidgetManifest>> {
  const manifests = new Map<string, WidgetManifest>();
  let entries;
  try {
    entries = await readdir(widgetsDir, { withFileTypes: true });
  } catch {
    return manifests;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'shared') continue;
    const file = path.join(widgetsDir, entry.name, 'widget.json');
    try {
      const raw = await readFile(file, 'utf8');
      const manifest = withCommonAppearance(parseManifest(JSON.parse(raw)));
      manifests.set(manifest.id, manifest);
    } catch (error) {
      console.warn(`[manifest] пропущен ${file}:`, error instanceof Error ? error.message : error);
    }
  }
  return manifests;
}
