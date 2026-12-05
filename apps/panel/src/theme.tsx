import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AppSettings, CustomTheme, ThemePreset } from '@obs-widgets/core';
import { api } from './api';
import { DEFAULT_CUSTOM_THEME, THEME_PRESETS, tokensForCustomTheme, type ThemeTokens } from './theme-presets';

type ThemeContextValue = {
  settings: AppSettings['theme'];
  isLoaded: boolean;
  setPreset: (preset: ThemePreset) => Promise<void>;
  cycle: () => void;
  previewCustomTheme: (theme: CustomTheme) => void;
  saveCustomTheme: (theme: CustomTheme) => Promise<void>;
};

const DEFAULT_THEME_SETTINGS: AppSettings['theme'] = {
  preset: 'graphite',
  custom: DEFAULT_CUSTOM_THEME,
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function colorLuminance(hex: string): number {
  const raw = hex.replace('#', '');
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return 0;
  const normalized = raw.length === 3 ? [...raw].map((part) => part + part).join('') : raw;
  const channels = [0, 2, 4].map((index) => parseInt(normalized.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function colorIsLight(hex: string): boolean {
  return colorLuminance(hex) > 0.52;
}

function applyTokens(tokens: ThemeTokens): void {
  const root = document.documentElement;
  const tokenNames = new Set([
    ...THEME_PRESETS.flatMap((preset) => Object.keys(preset.tokens)),
    ...Object.keys(tokensForCustomTheme(DEFAULT_CUSTOM_THEME)),
  ]);
  for (const token of tokenNames) root.style.removeProperty(token);
  for (const [token, value] of Object.entries(tokens)) root.style.setProperty(token, value);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings['theme']>(DEFAULT_THEME_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .settings()
      .then(async (appSettings) => {
        let next = appSettings.theme ?? DEFAULT_THEME_SETTINGS;
        const legacyChoice = localStorage.getItem('obs-widgets-theme');
        if (legacyChoice === 'dark' || legacyChoice === 'light' || legacyChoice === 'system') {
          const legacyPreset: ThemePreset =
            legacyChoice === 'dark' ? 'graphite' : legacyChoice === 'light' ? 'paper' : 'system';
          next = { ...next, preset: legacyPreset };
          localStorage.removeItem('obs-widgets-theme');
          await api.updateSettings({ theme: next });
        }
        if (active) {
          setSettings(next);
          setIsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const effectivePreset = settings.preset === 'system'
    ? (systemDark ? 'graphite' : 'paper')
    : settings.preset;
  const effectiveTheme =
    settings.preset === 'custom'
      ? colorIsLight(settings.custom.background)
        ? 'light'
        : 'dark'
      : effectivePreset === 'paper'
        ? 'light'
        : 'dark';

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    const basePreset =
      settings.preset === 'custom'
        ? effectiveTheme === 'light'
          ? 'paper'
          : 'graphite'
        : effectivePreset;
    const preset = THEME_PRESETS.find((item) => item.id === basePreset) ?? THEME_PRESETS[0]!;
    if (settings.preset === 'custom') {
      const customTokens = tokensForCustomTheme(settings.custom);
      customTokens['--on-primary'] =
        colorLuminance(settings.custom.accent) > 0.179 ? '#17121F' : '#FFFFFF';
      applyTokens({ ...preset.tokens, ...customTokens });
      return;
    }
    applyTokens(preset.tokens);
  }, [effectivePreset, effectiveTheme, settings]);

  const setPreset = useCallback(async (preset: ThemePreset) => {
    const next = { ...settings, preset };
    setSettings(next);
    await api.updateSettings({ theme: next });
  }, [settings]);

  const cycle = useCallback(() => {
    const choices: ThemePreset[] = ['graphite', 'paper', 'ocean', 'forest', 'system'];
    const currentIndex = choices.indexOf(settings.preset);
    const next = choices[(currentIndex + 1) % choices.length] ?? 'graphite';
    void setPreset(next).catch(() => undefined);
  }, [settings.preset, setPreset]);

  const previewCustomTheme = useCallback((custom: CustomTheme) => {
    setSettings((current) => ({ ...current, preset: 'custom', custom }));
  }, []);

  const saveCustomTheme = useCallback(async (custom: CustomTheme) => {
    const next: AppSettings['theme'] = { ...settings, preset: 'custom', custom };
    setSettings(next);
    await api.updateSettings({ theme: next });
  }, [settings]);

  const value = useMemo(
    () => ({ settings, isLoaded, setPreset, cycle, previewCustomTheme, saveCustomTheme }),
    [settings, isLoaded, setPreset, cycle, previewCustomTheme, saveCustomTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
