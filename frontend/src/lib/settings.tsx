import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'dark' | 'light';
export type BoardTheme = 'forest' | 'slate' | 'walnut' | 'coral';

export const BOARD_THEMES: Record<BoardTheme, { label: string; light: string; dark: string }> = {
  forest: { label: 'Forest', light: '#e9e4d4', dark: '#5f8a6b' },
  slate: { label: 'Slate', light: '#dee3e6', dark: '#7d93a5' },
  walnut: { label: 'Walnut', light: '#efd9b4', dark: '#b07f58' },
  coral: { label: 'Coral', light: '#f1e5dc', dark: '#c27767' },
};

export interface Settings {
  theme: Theme;
  boardTheme: BoardTheme;
  sound: boolean;
  showLegalMoves: boolean;
}

const DEFAULTS: Settings = { theme: 'dark', boardTheme: 'forest', sound: true, showLegalMoves: true };
const STORAGE_KEY = 'chess-arena.settings';

function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const merged = { ...DEFAULTS, ...stored };
    if (!(merged.boardTheme in BOARD_THEMES)) merged.boardTheme = DEFAULTS.boardTheme;
    if (merged.theme !== 'light' && merged.theme !== 'dark') merged.theme = DEFAULTS.theme;
    return merged;
  } catch {
    return DEFAULTS;
  }
}

interface SettingsContextValue {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
  }, [settings]);

  const value = useMemo(
    () => ({ settings, update: (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })) }),
    [settings],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
