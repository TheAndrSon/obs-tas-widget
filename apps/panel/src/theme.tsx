import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type ThemeChoice = 'dark' | 'light' | 'system';
type EffectiveTheme = 'dark' | 'light';

type ThemeContextValue = {
  choice: ThemeChoice;
  effective: EffectiveTheme;
  setChoice: (choice: ThemeChoice) => void;
  cycle: () => void;
};

const STORAGE_KEY = 'obs-widgets-theme';
const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'system' || stored === 'dark' ? stored : 'dark';
  });
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  const effective: EffectiveTheme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;

  useEffect(() => {
    document.documentElement.dataset.theme = effective;
    localStorage.setItem(STORAGE_KEY, choice);
  }, [choice, effective]);

  const setChoice = useCallback((next: ThemeChoice) => setChoiceState(next), []);
  const cycle = useCallback(() => {
    setChoiceState((current) => (current === 'dark' ? 'light' : current === 'light' ? 'system' : 'dark'));
  }, []);

  const value = useMemo(
    () => ({ choice, effective, setChoice, cycle }),
    [choice, effective, setChoice, cycle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
