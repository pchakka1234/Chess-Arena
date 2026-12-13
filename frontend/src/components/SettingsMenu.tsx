import { useEffect, useRef, useState } from 'react';
import { BOARD_THEMES, useSettings, type BoardTheme } from '../lib/settings';

export function SettingsMenu() {
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="settings" ref={ref}>
      <button className="icon-btn" aria-haspopup="true" aria-expanded={open} aria-label="Settings" onClick={() => setOpen((o) => !o)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      {open && (
        <div className="settings-popover" role="dialog" aria-label="Settings">
          <fieldset className="field">
            <legend>Appearance</legend>
            <div className="segmented">
              {(['dark', 'light'] as const).map((t) => (
                <label key={t} className={`segment${settings.theme === t ? ' selected' : ''}`}>
                  <input type="radio" name="theme" checked={settings.theme === t} onChange={() => update({ theme: t })} />
                  {t === 'dark' ? 'Dark' : 'Light'}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Board</legend>
            <div className="swatches">
              {(Object.keys(BOARD_THEMES) as BoardTheme[]).map((key) => (
                <label key={key} className={`swatch${settings.boardTheme === key ? ' selected' : ''}`} title={BOARD_THEMES[key].label}>
                  <input type="radio" name="board" checked={settings.boardTheme === key} onChange={() => update({ boardTheme: key })} />
                  <span className="swatch-squares" aria-hidden="true">
                    <i style={{ background: BOARD_THEMES[key].light }} />
                    <i style={{ background: BOARD_THEMES[key].dark }} />
                  </span>
                  <span className="sr-only">{BOARD_THEMES[key].label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="toggle">
            <input type="checkbox" checked={settings.sound} onChange={(e) => update({ sound: e.target.checked })} />
            Sound effects
          </label>
          <label className="toggle">
            <input type="checkbox" checked={settings.showLegalMoves} onChange={(e) => update({ showLegalMoves: e.target.checked })} />
            Show legal moves
          </label>
        </div>
      )}
    </div>
  );
}
