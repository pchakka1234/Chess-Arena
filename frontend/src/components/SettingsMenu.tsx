import { useEffect, useRef, useState } from 'react';
import { PIECE_STYLES, PieceIcon, type PieceStyle } from '../lib/pieces';
import { BOARD_THEMES, useSettings, type BoardTheme } from '../lib/settings';
import { Icon } from './icons/Icon';

/** Preferences popover. Everything is stored in localStorage and applies immediately. */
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
        <Icon name="settings" size={20} />
      </button>
      {open && (
        <div className="settings-popover" role="dialog" aria-label="Settings">
          <h2>Settings</h2>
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
                <label key={key} className={`swatch${settings.boardTheme === key ? ' selected' : ''}`}>
                  <input type="radio" name="board" checked={settings.boardTheme === key} onChange={() => update({ boardTheme: key })} />
                  <span className="swatch-squares" aria-hidden="true">
                    <i style={{ background: BOARD_THEMES[key].light }} />
                    <i style={{ background: BOARD_THEMES[key].dark }} />
                    <i style={{ background: BOARD_THEMES[key].dark }} />
                    <i style={{ background: BOARD_THEMES[key].light }} />
                  </span>
                  {BOARD_THEMES[key].label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Pieces</legend>
            <div className="piece-options">
              {(Object.keys(PIECE_STYLES) as PieceStyle[]).map((key) => (
                <label key={key} className={`piece-option${settings.pieceStyle === key ? ' selected' : ''}`}>
                  <input type="radio" name="pieces" checked={settings.pieceStyle === key} onChange={() => update({ pieceStyle: key })} />
                  <span className="pair" aria-hidden="true">
                    <PieceIcon piece="N" style={key} size={26} />
                    <PieceIcon piece="n" style={key} size={26} />
                  </span>
                  {PIECE_STYLES[key].label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Gameplay</legend>
            <label className="toggle switch">
              <span>Sound effects</span>
              <input type="checkbox" checked={settings.sound} onChange={(e) => update({ sound: e.target.checked })} />
            </label>
            <label className="toggle switch">
              <span>Show legal moves</span>
              <input type="checkbox" checked={settings.showLegalMoves} onChange={(e) => update({ showLegalMoves: e.target.checked })} />
            </label>
            <label className="toggle switch">
              <span>Board coordinates</span>
              <input type="checkbox" checked={settings.showCoordinates} onChange={(e) => update({ showCoordinates: e.target.checked })} />
            </label>
          </fieldset>
          <p className="faint small" style={{ margin: 0 }}>
            Animations follow your system&apos;s reduced-motion setting.
          </p>
        </div>
      )}
    </div>
  );
}
