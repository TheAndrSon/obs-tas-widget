import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseManifest, type SettingField, type WidgetManifest } from '@obs-widgets/core';

const BASE_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.accent',
    type: 'color',
    label: 'Акцент',
    default: '#A78BFA',
  },
  {
    key: 'appearance.text',
    type: 'color',
    label: 'Цвет текста',
    default: '#F2EDE7',
  },
  {
    key: 'appearance.glass',
    type: 'range',
    label: 'Стекло: прозрачность → матовость',
    default: 0.55,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.tinted',
    type: 'toggle',
    label: 'Тонировать стекло цветом фона',
    default: true,
  },
  {
    key: 'appearance.tint',
    type: 'color',
    label: 'Цвет тонировки',
    default: '#17121F',
  },
  {
    key: 'appearance.background',
    type: 'toggle',
    label: 'Фон виджета',
    default: true,
  },
  {
    key: 'appearance.backgroundImage',
    type: 'image',
    label: 'Фоновое изображение',
    default: '',
  },
  {
    key: 'appearance.backgroundImageOpacity',
    type: 'range',
    label: 'Прозрачность изображения',
    default: 0.35,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.radius',
    type: 'range',
    label: 'Скругление углов',
    default: 28,
    min: 0,
    max: 80,
    step: 1,
  },
  {
    key: 'appearance.shadow',
    type: 'toggle',
    label: 'Тень виджета',
    default: false,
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
    key: 'appearance.borderWidth',
    type: 'range',
    label: 'Обводка',
    default: 1,
    min: 0,
    max: 8,
    step: 0.5,
  },
  {
    key: 'appearance.borderColor',
    type: 'color',
    label: 'Цвет обводки',
    default: '#FFFFFF',
  },
  {
    key: 'appearance.material',
    type: 'select',
    label: 'Материал',
    default: 'none',
    options: [
      { value: 'none', label: 'Нет' },
      { value: 'glass', label: 'Стекло' },
      { value: 'stripes', label: 'Косые полосы' },
      { value: 'dots', label: 'Сетка-блюпринт' },
    ],
    help: 'Пока материал не выбран, подложка прозрачная.',
  },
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
    key: 'appearance.backgroundVideo',
    type: 'media',
    label: 'Фоновое видео',
    default: '',
    help: 'MP4, WebM или MOV до 25 МБ. Для прозрачности используйте WebM с альфа-каналом.',
  },
  {
    key: 'appearance.backgroundVideoEnabled',
    type: 'toggle',
    label: 'Показывать фоновое видео',
    default: true,
  },
  {
    key: 'appearance.backgroundVideoOpacity',
    type: 'range',
    label: 'Прозрачность видео',
    default: 0.8,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.backgroundVideoDim',
    type: 'range',
    label: 'Затемнение видео',
    default: 0,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.backgroundVideoAlpha',
    type: 'toggle',
    label: 'Прозрачный фон для видео с альфа-каналом',
    default: false,
    help: 'Работает с WebM, содержащим альфа-канал.',
  },
  {
    key: 'appearance.backgroundVideoLoop',
    type: 'toggle',
    label: 'Зацикливать видео',
    default: true,
  },
  {
    key: 'appearance.borderStyle',
    type: 'select',
    label: 'Эффект обводки',
    default: 'solid',
    options: [
      { value: 'solid', label: 'Обычная' },
      { value: 'neon', label: 'Неоновое свечение' },
      { value: 'pulse', label: 'Плавная пульсация' },
    ],
  },
  {
    key: 'appearance.borderInterval',
    type: 'range',
    label: 'Интервал пульсации, минут',
    default: 6,
    min: 3,
    max: 15,
    step: 1,
    help: 'В превью эффект проигрывается раз в 5–10 секунд.',
  },
  {
    key: 'appearance.borderGlow',
    type: 'range',
    label: 'Свечение обводки, px',
    default: 36,
    min: 0,
    max: 120,
    step: 1,
  },
  {
    key: 'appearance.borderGlowColor',
    type: 'color',
    label: 'Цвет свечения обводки',
    default: '#FFFFFF',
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

const TEXT_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.textFont',
    type: 'select',
    label: 'Шрифт текста',
    default: "'Manrope', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
    options: [
      {
        value: "'Manrope', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
        label: 'Как на проекте',
      },
      { value: "'Trebuchet MS', 'Segoe UI', sans-serif", label: 'Trebuchet MS' },
      { value: "Georgia, 'Times New Roman', serif", label: 'Georgia' },
      { value: "'Arial', 'Helvetica', sans-serif", label: 'Arial' },
      { value: "'Courier New', monospace", label: 'Courier New' },
      { value: "'Impact', 'Arial Black', sans-serif", label: 'Impact' },
    ],
  },
  {
    key: 'appearance.textShadow',
    type: 'toggle',
    label: 'Тень текста',
    default: false,
  },
  {
    key: 'appearance.textShadowColor',
    type: 'color',
    label: 'Цвет тени текста',
    default: '#000000',
  },
  {
    key: 'appearance.textShadowBlur',
    type: 'range',
    label: 'Размытие тени, px',
    default: 8,
    min: 0,
    max: 40,
    step: 1,
  },
  {
    key: 'appearance.textShadowX',
    type: 'range',
    label: 'Смещение тени X, px',
    default: 0,
    min: -20,
    max: 20,
    step: 1,
  },
  {
    key: 'appearance.textShadowY',
    type: 'range',
    label: 'Смещение тени Y, px',
    default: 2,
    min: -20,
    max: 20,
    step: 1,
  },
];

const PARTICLES_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.particles.type',
    type: 'select',
    label: 'Эффект фона',
    default: 'none',
    options: [
      { value: 'none', label: 'Нет' },
      { value: 'snow', label: 'Снегопад' },
      { value: 'rise', label: 'Частицы вверх' },
      { value: 'fall', label: 'Частицы вниз' },
      { value: 'sparkle', label: 'Мерцающие искры' },
      { value: 'bubbles', label: 'Пузыри' },
      { value: 'confetti', label: 'Конфетти' },
    ],
  },
  {
    key: 'appearance.particles.palette',
    type: 'select',
    label: 'Палитра частиц',
    default: 'custom',
    options: [
      { value: 'custom', label: 'Свои цвета' },
      { value: 'snow', label: 'Снег' },
      { value: 'fire', label: 'Огонь' },
      { value: 'neon', label: 'Неон' },
      { value: 'pastel', label: 'Пастель' },
      { value: 'gold', label: 'Золото' },
    ],
  },
  {
    key: 'appearance.particles.count',
    type: 'range',
    label: 'Количество частиц',
    default: 50,
    min: 0,
    max: 120,
    step: 1,
  },
  {
    key: 'appearance.particles.speed',
    type: 'range',
    label: 'Скорость',
    default: 1,
    min: 0.2,
    max: 3,
    step: 0.1,
  },
  {
    key: 'appearance.particles.sizeMin',
    type: 'range',
    label: 'Минимальный размер',
    default: 2,
    min: 0.5,
    max: 20,
    step: 0.5,
  },
  {
    key: 'appearance.particles.sizeMax',
    type: 'range',
    label: 'Максимальный размер',
    default: 6,
    min: 1,
    max: 30,
    step: 0.5,
  },
  {
    key: 'appearance.particles.direction',
    type: 'select',
    label: 'Направление',
    default: 'auto',
    options: [
      { value: 'auto', label: 'По эффекту' },
      { value: 'up', label: 'Вверх' },
      { value: 'down', label: 'Вниз' },
      { value: 'left', label: 'Влево' },
      { value: 'right', label: 'Вправо' },
    ],
  },
  {
    key: 'appearance.particles.drift',
    type: 'range',
    label: 'Сила рандомизации',
    default: 0.3,
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: 'appearance.particles.opacity',
    type: 'range',
    label: 'Прозрачность частиц',
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.particles.glow',
    type: 'range',
    label: 'Свечение частиц',
    default: 0,
    min: 0,
    max: 30,
    step: 1,
  },
  {
    key: 'appearance.particles.twinkle',
    type: 'range',
    label: 'Мерцание частиц',
    default: 0,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.particles.color1',
    type: 'color',
    label: 'Цвет частиц 1',
    default: '#FFFFFF',
  },
  {
    key: 'appearance.particles.color2',
    type: 'color',
    label: 'Цвет частиц 2',
    default: '#DBEAFE',
  },
  {
    key: 'appearance.particles.color3',
    type: 'color',
    label: 'Цвет частиц 3',
    default: '#A78BFA',
  },
];

const BAR_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.bar.fill',
    type: 'select',
    label: 'Заливка шкалы',
    default: 'gradient',
    options: [
      { value: 'solid', label: 'Цвет' },
      { value: 'gradient', label: 'Градиент' },
      { value: 'image', label: 'Изображение' },
    ],
  },
  { key: 'appearance.bar.color1', type: 'color', label: 'Цвет заливки 1', default: '#A78BFA' },
  { key: 'appearance.bar.color2', type: 'color', label: 'Цвет заливки 2', default: '#FFFFFF' },
  {
    key: 'appearance.bar.image',
    type: 'image',
    label: 'Изображение шкалы',
    default: '',
  },
  {
    key: 'appearance.bar.imageX',
    type: 'range',
    label: 'Позиция изображения X, %',
    default: 50,
    min: 0,
    max: 100,
    step: 1,
  },
  {
    key: 'appearance.bar.imageY',
    type: 'range',
    label: 'Позиция изображения Y, %',
    default: 50,
    min: 0,
    max: 100,
    step: 1,
  },
  {
    key: 'appearance.bar.imageOpacity',
    type: 'range',
    label: 'Плотность изображения',
    default: 0.8,
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    key: 'appearance.bar.glow',
    type: 'range',
    label: 'Свечение шкалы, px',
    default: 26,
    min: 0,
    max: 80,
    step: 1,
  },
  {
    key: 'appearance.bar.glowColor',
    type: 'color',
    label: 'Цвет свечения шкалы',
    default: '#A78BFA',
  },
  {
    key: 'appearance.bar.animation',
    type: 'select',
    label: 'Анимация шкалы',
    default: 'none',
    options: [
      { value: 'none', label: 'Нет' },
      { value: 'pulse', label: 'Пульсация' },
      { value: 'shimmer', label: 'Переливание' },
    ],
  },
  {
    key: 'appearance.bar.trackColor',
    type: 'color',
    label: 'Цвет незаполненной шкалы',
    default: '#F2EDE7',
  },
  {
    key: 'appearance.bar.trackOpacity',
    type: 'range',
    label: 'Плотность незаполненной шкалы',
    default: 0.12,
    min: 0,
    max: 1,
    step: 0.01,
  },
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
  {
    key: 'appearance.barOutlineEffect',
    type: 'select',
    label: 'Эффект обводки шкалы',
    default: 'solid',
    options: [
      { value: 'solid', label: 'Обычная' },
      { value: 'neon', label: 'Неон' },
      { value: 'pulse', label: 'Пульсация' },
    ],
  },
];

const TIMER_TEXT_APPEARANCE: SettingField[] = [
  {
    key: 'appearance.timerText.size',
    type: 'range',
    label: 'Размер цифр таймера, px',
    default: 176,
    min: 60,
    max: 240,
    step: 1,
  },
  {
    key: 'appearance.timerText.captionSize',
    type: 'range',
    label: 'Размер текста над таймером, px',
    default: 15,
    min: 8,
    max: 26,
    step: 1,
    help: 'Ограничение не даёт заголовку наложиться на таймер.',
  },
  {
    key: 'appearance.timerText.priceSize',
    type: 'range',
    label: 'Размер цены за минуту, px',
    default: 44,
    min: 20,
    max: 96,
    step: 1,
  },
  {
    key: 'appearance.timerText.colonColor',
    type: 'color',
    label: 'Цвет двоеточий',
    default: '#FFFFFF',
  },
  {
    key: 'appearance.timerText.color',
    type: 'color',
    label: 'Цвет цифр таймера',
    default: '#F2EDE7',
  },
  {
    key: 'appearance.timerText.captionColor',
    type: 'color',
    label: 'Цвет заголовка',
    default: '#F2EDE7',
  },
  {
    key: 'appearance.timerText.priceColor',
    type: 'color',
    label: 'Цвет цены за минуту',
    default: '#A78BFA',
  },
  {
    key: 'appearance.timerText.colonSize',
    type: 'range',
    label: 'Размер двоеточий, px',
    default: 176,
    min: 40,
    max: 220,
    step: 1,
  },
];

function withCommonAppearance(manifest: WidgetManifest): WidgetManifest {
  const keys = new Set(manifest.settings.map((field) => field.key));
  const extra = [...BASE_APPEARANCE, ...TEXT_APPEARANCE, ...PARTICLES_APPEARANCE];
  if (['donate-timer', 'goal-bar', 'prize-bar'].includes(manifest.id)) {
    extra.push(...BAR_APPEARANCE);
  }
  if (manifest.id === 'donate-timer') {
    extra.push(...TIMER_TEXT_APPEARANCE);
  }
  const missing = extra.filter((field) => !keys.has(field.key));
  const settings = manifest.settings.map((field) =>
    field.key === 'appearance.background'
      ? { ...field, help: 'Выключить — исчезнет только подложка виджета; фоновое изображение останется.' }
      : field,
  );
  if (missing.length === 0) return { ...manifest, settings };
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
