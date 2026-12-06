export type PanelAppearance = {
  accent: string;
  text: string;
  glass: number;
  tint: string;
  tinted: boolean;
  opaque?: boolean;
  gradient?: boolean;
  gradientTo?: string;
  backgroundImage?: string;
  backgroundImageEnabled?: boolean;
  backgroundImageOpacity?: number;
  backgroundImageDim?: number;
  backgroundImageX?: number;
  backgroundImageY?: number;
  radius?: number;
  borderWidth?: number;
  borderColor?: string;
  borderStyle?: 'solid' | 'neon';
  borderFlicker?: boolean;
  shadow?: boolean;
  shadowStrength?: number;
  contentTransparency?: number;
  barOutlineWidth?: number;
  barOutlineColor?: string;
};

function safeColor(value: string | undefined, fallback: string): string {
  return value && value.trim() ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

let flickerTimer: number | null = null;
let flickerEnabled = false;

function scheduleNeonFlicker(): void {
  if (!flickerEnabled || flickerTimer !== null) return;
  const delay = 180_000 + Math.random() * 720_000;
  flickerTimer = window.setTimeout(() => {
    flickerTimer = null;
    const pulses = [90, 70, 160, 60, 320];
    let offset = 0;
    pulses.forEach((duration, index) => {
      window.setTimeout(() => {
        document.body.classList.toggle('neon-flicker', index % 2 === 0);
      }, offset);
      offset += duration;
    });
    window.setTimeout(() => {
      document.body.classList.remove('neon-flicker');
      scheduleNeonFlicker();
    }, offset + 200);
  }, delay);
}

function setNeonFlicker(enabled: boolean): void {
  if (enabled === flickerEnabled) {
    if (enabled) scheduleNeonFlicker();
    return;
  }
  flickerEnabled = enabled;
  if (!enabled) {
    if (flickerTimer !== null) window.clearTimeout(flickerTimer);
    flickerTimer = null;
    document.body.classList.remove('neon-flicker');
    return;
  }
  scheduleNeonFlicker();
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
  const opaque = appearance.opaque === true;
  const gradient = appearance.gradient === true;
  const gradientTo = safeColor(appearance.gradientTo, '#2B2340');
  const transparency = clamp(appearance.contentTransparency ?? 0, 0, 1);
  const contentAlpha = (1 - transparency) * 100;

  root.setProperty('--accent', `color-mix(in srgb, ${accent} ${contentAlpha}%, transparent)`);
  root.setProperty('--text', `color-mix(in srgb, ${text} ${contentAlpha}%, transparent)`);
  root.setProperty('--glass-alpha', String(tinted ? 0.1 + glass * 0.74 : 0.025 + glass * 0.16));
  root.setProperty('--glass-blur', `${opaque ? 0 : Math.round(2 + glass * 36)}px`);
  root.setProperty('--glass-tint', tinted ? tint : '#ffffff');

  root.setProperty(
    '--panel-bg',
    opaque
      ? gradient
        ? `linear-gradient(135deg, ${tint}, ${gradientTo})`
        : tint
      : `color-mix(in srgb, ${tinted ? tint : '#ffffff'} calc(var(--glass-alpha) * 100%), transparent)`,
  );

  const borderWidth = Math.max(0, appearance.borderWidth ?? 1);
  const borderColor = safeColor(appearance.borderColor, '#FFFFFF');
  const neon = appearance.borderStyle === 'neon' && borderWidth > 0;

  root.setProperty('--panel-border-width', '0px');
  root.setProperty('--panel-border-color', 'transparent');
  root.setProperty('--panel-outline-width', `${borderWidth}px`);
  root.setProperty(
    '--panel-outline-color',
    neon ? borderColor : `color-mix(in srgb, ${borderColor} 30%, transparent)`,
  );

  if (defaults.radius !== undefined || appearance.radius !== undefined) {
    root.setProperty('--panel-radius', `${Math.max(0, appearance.radius ?? defaults.radius ?? 0)}px`);
  }

  const image = appearance.backgroundImage?.trim();
  const imageEnabled = appearance.backgroundImageEnabled !== false;
  root.setProperty('--panel-image', image && imageEnabled ? `url("${image.replace(/"/g, '\\"')}")` : 'none');
  root.setProperty(
    '--panel-image-opacity',
    String(clamp(appearance.backgroundImageOpacity ?? 0.35, 0, 1)),
  );
  root.setProperty('--panel-image-x', `${clamp(appearance.backgroundImageX ?? 50, 0, 100)}%`);
  root.setProperty('--panel-image-y', `${clamp(appearance.backgroundImageY ?? 50, 0, 100)}%`);
  root.setProperty(
    '--panel-image-dim',
    String(clamp(appearance.backgroundImageDim ?? 0, 0, 1)),
  );

  const shadowStrength = clamp(appearance.shadowStrength ?? 0.45, 0, 1);
  const layers: string[] = [];
  if (appearance.shadow === true) {
    layers.push(`0 18px 52px rgba(0, 0, 0, ${(0.18 + shadowStrength * 0.42).toFixed(2)})`);
  }
  if (neon) {
    layers.push(
      `0 0 4px ${borderColor}`,
      `0 0 14px ${borderColor}`,
      `0 0 34px color-mix(in srgb, ${borderColor} 65%, transparent)`,
    );
  }
  root.setProperty('--panel-box-shadow', layers.length ? layers.join(', ') : 'none');
  root.setProperty('--bar-outline-width', `${Math.max(0, appearance.barOutlineWidth ?? 0)}px`);
  root.setProperty(
    '--bar-outline-color',
    safeColor(appearance.barOutlineColor, 'rgba(255, 255, 255, 0.28)'),
  );

  setNeonFlicker(neon && appearance.borderFlicker === true);
}
