import { designPreview } from './design';
import { applyPanelLayers } from './effects';

export type MaterialKind = 'none' | 'glass' | 'solid' | 'gradient' | 'frosted' | 'neon' | 'metal';
export type BorderEffect = 'solid' | 'neon' | 'flicker' | 'pulse' | 'halo' | 'shimmer';
export type ParticleEffectType = 'none' | 'snow' | 'rise' | 'fall' | 'sparkle' | 'bubbles' | 'confetti';
export type ParticleDirection = 'auto' | 'left' | 'right' | 'up' | 'down';
export type ParticleSettings = {
  type: ParticleEffectType;
  count: number;
  speed: number;
  sizeMin: number;
  sizeMax: number;
  opacity: number;
  glow: number;
  twinkle: number;
  drift: number;
  direction: ParticleDirection;
  palette: string;
  color1: string;
  color2: string;
  color3: string;
};
export type BarAppearance = {
  fill: 'solid' | 'gradient' | 'image';
  color1: string;
  color2: string;
  image: string;
  imageX: number;
  imageY: number;
  imageOpacity: number;
  glow: number;
  glowColor: string;
  animation: 'none' | 'pulse' | 'shimmer';
  trackColor: string;
  trackOpacity: number;
};
export type TimerTextAppearance = {
  size: number;
  captionSize: number;
  priceSize: number;
  colonColor: string;
  colonSize: number;
  color: string;
  captionColor: string;
  priceColor: string;
};
export type PanelAppearance = {
  accent: string;
  text: string;
  glass: number;
  tint: string;
  tinted: boolean;
  material?: MaterialKind;
  opaque?: boolean;
  gradient?: boolean;
  gradientTo?: string;
  backgroundImage?: string;
  backgroundImageEnabled?: boolean;
  backgroundImageOpacity?: number;
  backgroundImageDim?: number;
  backgroundImageX?: number;
  backgroundImageY?: number;
  backgroundVideo?: string;
  backgroundVideoEnabled?: boolean;
  backgroundVideoOpacity?: number;
  backgroundVideoDim?: number;
  backgroundVideoAlpha?: boolean;
  backgroundVideoLoop?: boolean;
  radius?: number;
  borderWidth?: number;
  borderColor?: string;
  borderStyle?: BorderEffect;
  borderFlicker?: boolean;
  borderInterval?: number;
  shadow?: boolean;
  shadowStrength?: number;
  contentTransparency?: number;
  barOutlineWidth?: number;
  barOutlineColor?: string;
  barOutlineEffect?: 'solid' | 'neon' | 'pulse';
  textFont?: string;
  textShadow?: boolean;
  textShadowColor?: string;
  textShadowBlur?: number;
  textShadowX?: number;
  textShadowY?: number;
  particles?: ParticleSettings;
  bar?: BarAppearance;
  timerText?: TimerTextAppearance;
  textPositions?: Record<string, { x: number; y: number }>;
  priceBorderWidth?: number;
  priceBorderColor?: string;
  priceBorderEffect?: BorderEffect;
  priceBorderInterval?: number;
};

function safeColor(value: string | undefined, fallback: string): string {
  return value && value.trim() ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

let flickerTimer: number | null = null;
let flickerEnabled = false;
let flickerInterval = 6;

function scheduleNeonFlicker(): void {
  if (!flickerEnabled || flickerTimer !== null) return;
  const delay = designPreview
    ? 5000 + Math.random() * 5000
    : Math.max(3, flickerInterval) * 60_000 * (0.7 + Math.random() * 0.6);
  flickerTimer = window.setTimeout(() => {
    flickerTimer = null;
    document.body.classList.add('glow-flicker');
    window.setTimeout(() => {
      document.body.classList.remove('glow-flicker');
      scheduleNeonFlicker();
    }, 1800);
  }, delay);
}

function setFlicker(enabled: boolean, interval: number): void {
  flickerInterval = interval;
  if (enabled === flickerEnabled) {
    if (enabled) scheduleNeonFlicker();
    return;
  }
  flickerEnabled = enabled;
  if (!enabled) {
    if (flickerTimer !== null) window.clearTimeout(flickerTimer);
    flickerTimer = null;
    document.body.classList.remove('glow-flicker');
    return;
  }
  scheduleNeonFlicker();
}

function setBodyEffect(name: string, enabled: boolean): void {
  document.body.classList.toggle(name, enabled);
}

function materialBackground(
  appearance: PanelAppearance,
  tint: string,
  tinted: boolean,
  glass: number,
  gradientTo: string,
): { background: string; blur: number } {
  const material = appearance.material ?? 'none';
  if (material === 'none') {
    return { background: 'transparent', blur: 0 };
  }
  if (material === 'solid') {
    return { background: tint, blur: 0 };
  }
  if (material === 'gradient') {
    return { background: `linear-gradient(135deg, ${tint}, ${gradientTo})`, blur: 0 };
  }
  if (material === 'metal') {
    return {
      background: `linear-gradient(135deg, color-mix(in srgb, ${tint} 72%, white), color-mix(in srgb, ${gradientTo} 76%, black))`,
      blur: 0,
    };
  }
  if (material === 'frosted') {
    return {
      background: `color-mix(in srgb, ${tinted ? tint : '#ffffff'} ${Math.round((0.32 + glass * 0.42) * 100)}%, transparent)`,
      blur: 42,
    };
  }
  if (material === 'neon') {
    return {
      background: `color-mix(in srgb, ${tinted ? tint : '#17121F'} 78%, transparent)`,
      blur: 18,
    };
  }
  return {
    background: `color-mix(in srgb, ${tinted ? tint : '#ffffff'} calc(var(--glass-alpha) * 100%), transparent)`,
    blur: Math.round(2 + glass * 36),
  };
}

export function applyPanelAppearance(
  appearance: PanelAppearance,
  defaults: { radius?: number } = {},
): void {
  const root = document.documentElement.style;
  const glass = clamp(appearance.glass ?? 0.55, 0, 1);
  const tinted = appearance.tinted !== false;
  const tint = safeColor(appearance.tint, '#17121F');
  const accent = safeColor(appearance.accent, '#A78BFA');
  const text = safeColor(appearance.text, '#F2EDE7');
  const gradientTo = safeColor(appearance.gradientTo, '#2B2340');
  const transparency = clamp(appearance.contentTransparency ?? 0, 0, 1);
  const contentAlpha = (1 - transparency) * 100;
  const font = safeColor(
    appearance.textFont,
    "'Manrope', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  );

  root.setProperty('--font', font);
  root.setProperty('--accent', `color-mix(in srgb, ${accent} ${contentAlpha}%, transparent)`);
  root.setProperty('--text', `color-mix(in srgb, ${text} ${contentAlpha}%, transparent)`);
  root.setProperty('--glass-alpha', String(tinted ? 0.1 + glass * 0.74 : 0.025 + glass * 0.16));
  root.setProperty('--glass-tint', tinted ? tint : '#ffffff');
  root.setProperty('--glass-gradient-to', gradientTo);

  const material = materialBackground(appearance, tint, tinted, glass, gradientTo);
  root.setProperty('--panel-bg', material.background);
  root.setProperty('--glass-blur', `${material.blur}px`);

  const borderWidth = Math.max(0, appearance.borderWidth ?? 1);
  const borderColor = safeColor(appearance.borderColor, '#FFFFFF');
  const effect = appearance.borderStyle ?? 'solid';
  const glowing = borderWidth > 0 && effect !== 'solid';

  root.setProperty('--panel-border-width', '0px');
  root.setProperty('--panel-border-color', 'transparent');
  root.setProperty('--panel-outline-width', `${borderWidth}px`);
  root.setProperty('--panel-outline-color', borderColor);
  root.setProperty('--panel-shimmer-color', accent);
  root.setProperty('--panel-glow-alpha', '1');
  root.setProperty('--panel-glow-color', borderColor);

  if (defaults.radius !== undefined || appearance.radius !== undefined) {
    root.setProperty('--panel-radius', `${Math.max(0, appearance.radius ?? defaults.radius ?? 0)}px`);
  }

  const video = appearance.backgroundVideo?.trim();
  const videoEnabled = appearance.backgroundVideoEnabled !== false;
  const image = appearance.backgroundImage?.trim();
  const imageEnabled = appearance.backgroundImageEnabled !== false && !(video && videoEnabled);
  root.setProperty('--panel-image', image && imageEnabled ? `url("${image.replace(/"/g, '\\"')}")` : 'none');
  root.setProperty(
    '--panel-image-opacity',
    String(clamp(appearance.backgroundImageOpacity ?? 0.35, 0, 1)),
  );
  root.setProperty('--panel-image-x', `${clamp(appearance.backgroundImageX ?? 50, 0, 100)}%`);
  root.setProperty('--panel-image-y', `${clamp(appearance.backgroundImageY ?? 50, 0, 100)}%`);
  root.setProperty('--panel-image-dim', String(clamp(appearance.backgroundImageDim ?? 0, 0, 1)));

  const shadowStrength = clamp(appearance.shadowStrength ?? 0.45, 0, 1);
  const layers: string[] = [];
  if (appearance.shadow === true) {
    layers.push(`0 18px 52px rgba(0, 0, 0, ${(0.18 + shadowStrength * 0.42).toFixed(2)})`);
  }
  if (glowing) {
    layers.push(
      `0 0 5px color-mix(in srgb, var(--panel-glow-color) calc(var(--panel-glow-alpha) * 100%), transparent)`,
      `0 0 16px color-mix(in srgb, var(--panel-glow-color) calc(var(--panel-glow-alpha) * 80%), transparent)`,
      `0 0 36px color-mix(in srgb, var(--panel-glow-color) calc(var(--panel-glow-alpha) * 55%), transparent)`,
    );
  }
  if (material === 'neon') {
    layers.push(
      `0 0 24px color-mix(in srgb, ${accent} 38%, transparent)`,
      `0 0 60px color-mix(in srgb, ${accent} 18%, transparent)`,
    );
  }
  root.setProperty('--panel-box-shadow', layers.length ? layers.join(', ') : 'none');
  root.setProperty('--bar-outline-width', `${Math.max(0, appearance.barOutlineWidth ?? 0)}px`);
  root.setProperty(
    '--bar-outline-color',
    safeColor(appearance.barOutlineColor, 'rgba(255, 255, 255, 0.28)'),
  );
  const barOutlineEffect = appearance.barOutlineEffect ?? 'solid';
  root.setProperty(
    '--bar-outline-glow',
    barOutlineEffect === 'neon' ? '12px' : barOutlineEffect === 'pulse' ? '8px' : '0px',
  );
  root.setProperty(
    '--bar-outline-animation',
    barOutlineEffect === 'pulse' ? 'barOutlinePulse 2.2s ease-in-out infinite' : 'none',
  );

  const shadowEnabled = appearance.textShadow === true;
  if (shadowEnabled) {
    root.setProperty(
      '--text-shadow',
      `${appearance.textShadowX ?? 0}px ${appearance.textShadowY ?? 2}px ${appearance.textShadowBlur ?? 8}px ${safeColor(appearance.textShadowColor, 'rgba(0,0,0,0.55)')}`,
    );
  } else {
    root.removeProperty('--text-shadow');
  }

  const textFx = appearance.timerText;
  if (textFx) {
    root.setProperty('--timer-size', `${clamp(textFx.size, 60, 240)}px`);
    root.setProperty('--caption-size', `${clamp(textFx.captionSize, 8, 26)}px`);
    root.setProperty('--price-size', `${clamp(textFx.priceSize, 20, 96)}px`);
    root.setProperty('--colon-size', `${clamp(textFx.colonSize, 40, 220)}px`);
    root.setProperty('--colon-color', safeColor(textFx.colonColor, '#FFFFFF'));
    root.setProperty('--timer-color', safeColor(textFx.color, '#F2EDE7'));
    root.setProperty('--caption-color', safeColor(textFx.captionColor, '#F2EDE7'));
    root.setProperty('--price-color', safeColor(textFx.priceColor, '#A78BFA'));
  }

  const bar = appearance.bar;
  if (bar) {
    const c1 = safeColor(bar.color1, '#A78BFA');
    const c2 = safeColor(bar.color2, '#FFFFFF');
    let fill = c1;
    if (bar.fill === 'gradient') fill = `linear-gradient(90deg, ${c1}, ${c2})`;
    if (bar.fill === 'image' && bar.image) {
      fill = `linear-gradient(rgba(17, 14, 22, ${(1 - clamp(bar.imageOpacity, 0, 1)).toFixed(2)}), rgba(17, 14, 22, ${(1 - clamp(bar.imageOpacity, 0, 1)).toFixed(2)})), url("${bar.image.replace(/"/g, '\\"')}")`;
    }
    root.setProperty('--bar-fill-bg', fill);
    root.setProperty('--bar-fill-size', bar.fill === 'image' ? 'cover' : 'auto');
    root.setProperty('--bar-fill-position', `${clamp(bar.imageX, 0, 100)}% ${clamp(bar.imageY, 0, 100)}%`);
    if (bar.animation === 'shimmer') {
      root.setProperty('--bar-fill-size', '220% 100%');
    }
    root.setProperty('--bar-glow', `${clamp(bar.glow, 0, 80)}px`);
    root.setProperty('--bar-glow-color', safeColor(bar.glowColor, c1));
    root.setProperty(
      '--bar-animation',
      bar.animation === 'pulse'
        ? 'barPulse 2.2s ease-in-out infinite'
        : bar.animation === 'shimmer'
          ? 'barShimmer 2.8s linear infinite'
          : 'none',
    );
    root.setProperty(
      '--bar-track-bg',
      `color-mix(in srgb, ${safeColor(bar.trackColor, '#F2EDE7')} ${Math.round(clamp(bar.trackOpacity, 0, 1) * 100)}%, var(--glass-tint))`,
    );
  }

  setFlicker(effect === 'flicker', appearance.borderInterval ?? 6);
  setBodyEffect('glow-pulse', effect === 'pulse');
  setBodyEffect('glow-halo', effect === 'halo');
  setBodyEffect('glow-shimmer', effect === 'shimmer');
  setBodyEffect('glow-neon', effect === 'neon' || effect === 'flicker');

  applyPanelLayers(appearance);
}
