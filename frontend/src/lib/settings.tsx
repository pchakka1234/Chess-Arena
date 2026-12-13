import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PIECE_STYLES, type PieceStyle } from './pieces';

export type Theme = 'dark' | 'light';
export type BoardTheme = 'emerald' | 'wood' | 'slate' | 'stone';

export const BOARD_THEMES: Record<BoardTheme, { label: string; light: string; dark: string }> = {
  emerald: { label: 'Classic green', light: '#ebe6d3', dark: '#5b8a6c' },
  wood: { label: 'Natural wood', light: '#ecd6b0', dark: '#a8774f' },
  slate: { label: 'Slate blue', light: '#dfe5ea', dark: '#6f8aa3' },
  stone: { label: 'Modern neutral', light: '#e4e1da', dark: '#8f8a80' },
};

/** Analysis speed presets: the search depth used for interactive analysis. */
export const ANALYSIS_DEPTHS = { fast: 14, balanced: 18, deep: 22 } as const;
export type AnalysisSpeed = keyof typeof ANALYSIS_DEPTHS;

export interface Settings {
  theme: Theme;
  boardTheme: BoardTheme;
  pieceStyle: PieceStyle;
  sound: boolean;
  showLegalMoves: boolean;
  showCoordinates: boolean;
  engineLines: 1 | 3 | 5;
  analysisSpeed: AnalysisSpeed;
}

const DEFAULTS: Settings = {
  theme: 'dark',
  boardTheme: 'emerald',
  pieceStyle: 'classic',
  sound: true,
  showLegalMoves: true,
  showCoordinates: true,
  engineLines: 3,
  analysisSpeed: 'balanced',
};
const STORAGE_KEY = 'chess-arena.settings';

/** Reads saved preferences, dropping anything unknown (e.g. a board theme from an older version). */
export function loadSettings(raw: string | null = localStorage.getItem(STORAGE_KEY)): Settings {
  try {
    const stored = JSON.parse(raw ?? '{}') as Partial<Settings>;
    const merged: Settings = { ...DEFAULTS, ...stored };
    if (!(merged.boardTheme in BOARD_THEMES)) merged.boardTheme = DEFAULTS.boardTheme;
    if (!(merged.pieceStyle in PIECE_STYLES)) merged.pieceStyle = DEFAULTS.pieceStyle;
    if (merged.theme !== 'light' && merged.theme !== 'dark') merged.theme = DEFAULTS.theme;
    if (![1, 3, 5].includes(merged.engineLines)) merged.engineLines = DEFAULTS.engineLines;
    if (!(merged.analysisSpeed in ANALYSIS_DEPTHS)) merged.analysisSpeed = DEFAULTS.analysisSpeed;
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
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    const board = BOARD_THEMES[settings.boardTheme];
    root.style.setProperty('--board-light', board.light);
    root.style.setProperty('--board-dark', board.dark);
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
