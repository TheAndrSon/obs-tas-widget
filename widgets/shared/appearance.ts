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
  backgroundImageOpacity?: number;
  radius?: number;
  borderWidth?: number;
  borderColor?: string;
};

function safeColor(value: string | undefined, fallback: string): string {
  return value && value.trim() ? value : fallback;
}

export function applyPanelAppearance(
  appearance: PanelAppearance,
  defaults: { radius?: number } = {},
): void {
  const root = document.documentElement.style;
  const glass = Math.min(1, Math.max(0, appearance.glass ?? 0.55));
  const tinted = appearance.tinted !== false;
  const tint = safeColor(appearance.tint, '#17121F');
  const accent = safeColor(appearance.accent, '#A78BFA');
  const opaque = appearance.opaque === true;
  const gradient = appearance.gradient === true;
  const gradientTo = safeColor(appearance.gradientTo, '#2B2340');

  root.setProperty('--accent', accent);
  root.setProperty('--text', safeColor(appearance.text, '#F2EDE7'));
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
  root.setProperty('--panel-border-width', `${Math.max(0, appearance.borderWidth ?? 1)}px`);
  root.setProperty(
    '--panel-border-color',
    `color-mix(in srgb, ${safeColor(appearance.borderColor, '#FFFFFF')} 30%, transparent)`,
  );
  if (defaults.radius !== undefined || appearance.radius !== undefined) {
    root.setProperty('--panel-radius', `${Math.max(0, appearance.radius ?? defaults.radius ?? 0)}px`);
  }
  const image = appearance.backgroundImage?.trim();
  root.setProperty('--panel-image', image ? `url("${image.replace(/"/g, '\\"')}")` : 'none');
  root.setProperty(
    '--panel-image-opacity',
    String(Math.min(1, Math.max(0, appearance.backgroundImageOpacity ?? 0.35))),
  );
}
