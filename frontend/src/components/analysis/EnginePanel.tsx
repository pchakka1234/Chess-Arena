import { Chess } from 'chess.js';
import { useMemo } from 'react';
import type { EngineLine, EngineStatus } from '../../engine/stockfish';
import { formatEval } from '../../analysis/review';
import { ANALYSIS_DEPTHS, useSettings, type AnalysisSpeed } from '../../lib/settings';

interface EnginePanelProps {
  enabled: boolean;
  onToggle: (on: boolean) => void;
  fen: string;
  lines: EngineLine[];
  depth: number;
  done: boolean;
  terminal: boolean;
  status: EngineStatus;
  /** Starts a fresh engine after a failure. */
  onRestart?: () => void;
  /** Plays the first `count` moves of a line from the current position. */
  onPlayLine: (ucis: string[]) => void;
}

const SPEED_LABEL: Record<AnalysisSpeed, string> = { fast: 'Fast', balanced: 'Balanced', deep: 'Deep' };

/** Stockfish lines for the shown position. Clicking any move in a line plays the line up to that move. */
export function EnginePanel({ enabled, onToggle, fen, lines, depth, done, terminal, status, onRestart, onPlayLine }: EnginePanelProps) {
  const { settings, update } = useSettings();
  const target = ANALYSIS_DEPTHS[settings.analysisSpeed];

  const rendered = useMemo(
    () =>
      lines.map((line) => {
        const chess = new Chess(fen);
        const moves: { san: string; number?: string }[] = [];
        for (const [i, uci] of line.pv.slice(0, 12).entries()) {
          const turn = chess.turn();
          const moveNumber = chess.moveNumber();
          try {
            const san = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
            moves.push({ san, number: turn === 'w' ? `${moveNumber}.` : i === 0 ? `${moveNumber}…` : undefined });
          } catch {
            break;
          }
        }
        return { line, moves };
      }),
    [lines, fen],
  );

  const statusText = (() => {
    if (status === 'error') return 'Stockfish stopped responding.';
    if (terminal) return 'Game over in this position.';
    if (status === 'loading') return 'Loading Stockfish…';
    if (lines.length === 0) return 'Analysing…';
    return done ? `Depth ${depth} · complete` : `Depth ${depth}/${target}`;
  })();

  return (
    <div className="analysis-panel">
      <div className="analysis-header">
        <h2>Engine</h2>
        <label className="switch">
          <span>{enabled ? 'On' : 'Off'}</span>
          <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} aria-label="Engine analysis" />
        </label>
      </div>
      {enabled && (
        <>
          <div className="engine-options">
            <label>
              Lines{' '}
              <select
                className="select"
                value={settings.engineLines}
                onChange={(e) => update({ engineLines: Number(e.target.value) as 1 | 3 | 5 })}
              >
                {[1, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Depth{' '}
              <select className="select" value={settings.analysisSpeed} onChange={(e) => update({ analysisSpeed: e.target.value as AnalysisSpeed })}>
                {(Object.keys(ANALYSIS_DEPTHS) as AnalysisSpeed[]).map((s) => (
                  <option key={s} value={s}>
                    {SPEED_LABEL[s]} ({ANALYSIS_DEPTHS[s]})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="engine-lines" aria-live="polite">
            {rendered.map(({ line, moves }) => {
              const whiteBetter = line.mate !== null ? line.mate > 0 : (line.cp ?? 0) >= 0;
              return (
                <div key={line.multipv} className="engine-line">
                  <span className={`engine-score${whiteBetter ? '' : ' black'}`}>{formatEval(line)}</span>
                  <span className="engine-pv">
                    {moves.map((m, i) => (
                      <span key={i}>
                        {m.number && <span className="pv-num">{m.number}</span>}
                        <button
                          className="pv-move"
                          onClick={() => onPlayLine(line.pv.slice(0, i + 1))}
                          title="Play this line up to here"
                        >
                          {m.san}
                        </button>
                      </span>
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="engine-meta" role="status">
            {!done && !terminal && status === 'ready' && <span className="spinner small" aria-hidden="true" />}
            <span>{statusText}</span>
            {status === 'error' && onRestart && (
              <button className="btn btn-ghost btn-small" onClick={onRestart}>
                Restart engine
              </button>
            )}
            <span className="faint">· Stockfish 19 lite</span>
          </p>
        </>
      )}
    </div>
  );
}
