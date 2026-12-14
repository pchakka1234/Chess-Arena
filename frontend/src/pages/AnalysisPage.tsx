import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImportError, MAX_IMPORT_CHARS, countGames, parsePgn, validateFen } from '../analysis/pgn';
import { createTree, hasVariations, isTerminal, toPgn, type AnalysisTree } from '../analysis/tree';
import { terminalEval } from '../analysis/review';
import { useTree, useTreeKeyboard, useTreeView } from '../analysis/useTree';
import { Board, type BoardArrow } from '../components/Board';
import { EnginePanel } from '../components/analysis/EnginePanel';
import { MoveTree } from '../components/analysis/MoveTree';
import { EvalBar } from '../components/EvalBar';
import { Icon } from '../components/icons/Icon';
import { ConfirmDialog } from '../components/Modal';
import { ReviewControls } from '../components/ReviewControls';
import { useAnalysis, useEngineInstance } from '../hooks/useEngine';
import { downloadText } from '../lib/download';
import { PieceIcon } from '../lib/pieces';
import { ANALYSIS_DEPTHS, useSettings } from '../lib/settings';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
const STORAGE_KEY = 'chess-arena.analysis';

type Panel = 'moves' | 'import' | 'editor';

/** Restores the last session's analysis (as PGN) so a refresh does not lose work. */
function restore(): Loaded {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) return keepHeaders(parsePgn(saved));
  } catch {
    /* ignore a corrupt or oversized save */
  }
  return { tree: createTree(START_FEN), headers: {} };
}

/** A loaded tree and the headers of the game it came from (empty for a FEN or a new board). */
interface Loaded {
  tree: AnalysisTree;
  headers: Record<string, string>;
}

/** Keeps an imported game's own headers for export. SetUp/FEN are rebuilt from the tree, and Result is kept apart. */
function keepHeaders(parsed: { tree: AnalysisTree; headers: Record<string, string> }): Loaded {
  const headers = Object.fromEntries(Object.entries(parsed.headers).filter(([k]) => k !== 'SetUp' && k !== 'FEN'));
  return { tree: parsed.tree, headers };
}

/** The headers and result to export: the imported game's, or Chess Arena's defaults. */
function exportHeaders(headers: Record<string, string>, extra: Record<string, string> = {}): [Record<string, string>, string] {
  const { Result: result = '*', ...rest } = headers;
  return [{ Event: 'Chess Arena analysis', ...rest, ...extra }, result];
}

/**
 * The standalone analysis board: the same tree, engine and move list as post-game review, starting from any position.
 * Nothing here touches the server.
 */
export function AnalysisPage() {
  const { settings } = useSettings();
  const [base, setBase] = useState<{ key: number } & Loaded>(() => ({ key: 0, ...restore() }));
  const [tree, dispatch] = useTree(String(base.key), () => base.tree);
  const view = useTreeView(tree);
  const [flipped, setFlipped] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [panel, setPanel] = useState<Panel>('moves');
  const [confirm, setConfirm] = useState<'reset' | 'clear' | null>(null);
  const [editorFen, setEditorFen] = useState<string | null>(null);
  const [editPiece, setEditPiece] = useState('P');
  useTreeKeyboard(dispatch, editorFen === null);

  const { engine, status, restart } = useEngineInstance(engineOn && editorFen === null);
  const analysis = useAnalysis(engine, view.current.fen, engineOn && editorFen === null, ANALYSIS_DEPTHS[settings.analysisSpeed], settings.engineLines);

  // Keep a copy of the work in this tab's session storage.
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, toPgn(tree, ...exportHeaders(base.headers)));
    } catch {
      /* storage full or unavailable */
    }
  }, [tree, base.headers]);

  const load = (next: AnalysisTree | Loaded) => {
    const loaded = 'nodes' in next ? { tree: next, headers: {} } : next;
    setBase((b) => ({ key: b.key + 1, ...loaded }));
    setEditorFen(null);
    setPanel('moves');
  };

  const orientation = flipped ? 'BLACK' : 'WHITE';
  const arrows: BoardArrow[] = [];
  if (engineOn && !analysis.terminal && editorFen === null) {
    analysis.lines.slice(0, 2).forEach((line, i) => {
      const uci = line.pv[0];
      if (uci) arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), color: i === 0 ? 'rgba(52, 181, 133, 0.9)' : 'rgba(52, 181, 133, 0.4)' });
    });
  }

  const exportPgn = () => downloadText('chess-arena-analysis.pgn', toPgn(tree, ...exportHeaders(base.headers, { Annotator: 'Chess Arena' })), 'application/x-chess-pgn');

  return (
    <main className="page game-page analysis-page">
      <div className="game-layout">
        <section className="board-column" aria-label="Analysis board">
          <div className="board-row">
            <EvalBar
              line={engineOn && editorFen === null ? (analysis.lines[0] ?? null) : null}
              terminal={engineOn && editorFen === null && isTerminal(view.current.fen) ? terminalEval(view.current.fen) : null}
              flipped={orientation === 'BLACK'}
            />
            <Board
              fen={editorFen ?? view.current.fen}
              orientation={orientation}
              movableColors={editorFen === null ? ['WHITE', 'BLACK'] : []}
              lastMove={editorFen === null ? view.lastMove : null}
              checkColor={editorFen === null ? view.checkColor : null}
              onMove={(uci) => dispatch({ type: 'play', uci })}
              arrows={arrows}
              onEditSquare={editorFen === null ? undefined : (sq) => setEditorFen((f) => (f ? editSquare(f, sq, editPiece) : f))}
            />
          </div>
        </section>

        <aside className="side-panel" aria-label="Analysis tools">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Analysis board</p>
              <p className="status-line">
                {editorFen !== null ? 'Set up a position' : `${view.sideToMove === 'WHITE' ? 'White' : 'Black'} to move`}
              </p>
            </div>
            <button className="icon-btn" onClick={() => setFlipped((f) => !f)} aria-label="Flip board" title="Flip board">
              <Icon name="flip" />
            </button>
          </div>
          <p className="opening-line">
            {editorFen !== null ? (
              <span className="faint">Place pieces, then analyse the position</span>
            ) : view.opening ? (
              <>
                <Icon name="book" size={15} />
                <span className="eco">{view.opening.eco}</span> {view.opening.name}
              </>
            ) : (
              <span className="faint">No named opening for this position</span>
            )}
          </p>

          <div className="tabs" role="tablist" aria-label="Analysis tools">
            {(['moves', 'import', 'editor'] as Panel[]).map((p) => (
              <button
                key={p}
                role="tab"
                className="tab"
                aria-selected={panel === p}
                onClick={() => {
                  setPanel(p);
                  if (p === 'editor' && editorFen === null) setEditorFen(view.current.fen);
                  if (p !== 'editor') setEditorFen(null);
                }}
              >
                {p === 'moves' ? 'Moves' : p === 'import' ? 'Import' : 'Set up'}
              </button>
            ))}
          </div>

          {panel === 'moves' && (
            <>
              <div className="moves-panel">
                <MoveTree tree={tree} dispatch={dispatch} />
              </div>
              <ReviewControls
                onFirst={() => dispatch({ type: 'first' })}
                onPrev={() => dispatch({ type: 'back' })}
                onNext={() => dispatch({ type: 'forward' })}
                onLast={() => dispatch({ type: 'last' })}
                canBack={view.current.parentId !== null}
                canForward={view.current.children.length > 0}
              />
              <div className="toolbar">
                <button className="btn btn-ghost btn-small" disabled={view.current.mainline} onClick={() => dispatch({ type: 'returnToMainline' })}>
                  <Icon name="undo" size={16} /> Main line
                </button>
                <button className="btn btn-ghost btn-small" disabled={!hasVariations(tree)} onClick={() => setConfirm('clear')}>
                  <Icon name="trash" size={16} /> Clear variations
                </button>
                <button className="btn btn-ghost btn-small" onClick={exportPgn}>
                  <Icon name="download" size={16} /> Export PGN
                </button>
                <button className="btn btn-ghost btn-small" onClick={() => setConfirm('reset')}>
                  Reset board
                </button>
              </div>
              <EnginePanel
                enabled={engineOn}
                onToggle={setEngineOn}
                fen={view.current.fen}
                lines={analysis.lines}
                depth={analysis.depth}
                done={analysis.done}
                terminal={analysis.terminal}
                status={status}
                onRestart={restart}
                onPlayLine={(ucis) => dispatch({ type: 'playLine', from: tree.currentId, ucis })}
              />
            </>
          )}

          {panel === 'import' && <ImportPanel fen={view.current.fen} onLoad={load} />}

          {panel === 'editor' && editorFen !== null && (
            <PositionEditor fen={editorFen} onChange={setEditorFen} onLoad={(fen) => load(createTree(fen))} piece={editPiece} onPiece={setEditPiece} />
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm === 'reset' ? 'Reset the board?' : 'Clear all variations?'}
        message={
          confirm === 'reset'
            ? 'All moves and variations on this board will be removed, and it will return to the starting position.'
            : 'Every side line will be removed and only the main line kept.'
        }
        confirmLabel={confirm === 'reset' ? 'Reset' : 'Clear variations'}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm === 'reset') load(createTree(START_FEN));
          else dispatch({ type: 'clearVariations' });
          setConfirm(null);
        }}
      />
    </main>
  );
}

function ImportPanel({ fen, onLoad }: { fen: string; onLoad: (loaded: AnalysisTree | Loaded) => void }) {
  const [fenText, setFenText] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [gameIndex, setGameIndex] = useState(0);
  const games = pgnText.trim() ? countGames(pgnText) : 0;
  const fileRef = useRef<HTMLInputElement>(null);

  const attempt = (fn: () => AnalysisTree | Loaded) => {
    try {
      setError(null);
      onLoad(fn());
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'That input could not be read.');
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_CHARS) {
      setError('That file is too large (limit 200 KB).');
      return;
    }
    const text = await file.text();
    // A file with several games is shown in the text box so one can be picked; a single game loads at once.
    if (countGames(text) > 1) {
      setPgnText(text);
      setGameIndex(0);
      setError(null);
      return;
    }
    attempt(() => keepHeaders(parsePgn(text)));
  };

  return (
    <div className="import-panel">
      <label className="field">
        <span>Current position (FEN)</span>
        <div className="copy-row">
          <input className="input mono small" readOnly value={fen} aria-label="Current FEN" onFocus={(e) => e.target.select()} />
          <button
            className="btn btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(fen);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                setError('Copy failed. Select the FEN and copy it manually.');
              }
            }}
          >
            <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </label>
      <label className="field">
        <span>Load a FEN</span>
        <div className="copy-row">
          <input className="input mono small" value={fenText} maxLength={120} onChange={(e) => setFenText(e.target.value)} placeholder="rnbqkbnr/pppppppp/8/… w KQkq - 0 1" aria-label="FEN to load" />
          <button className="btn btn-primary" disabled={!fenText.trim()} onClick={() => attempt(() => createTree(validateFen(fenText)))}>
            Load
          </button>
        </div>
      </label>
      <label className="field">
        <span>Paste PGN (variations and comments are supported)</span>
        <textarea
          className="textarea"
          value={pgnText}
          maxLength={MAX_IMPORT_CHARS}
          onChange={(e) => {
            setPgnText(e.target.value);
            setGameIndex(0);
          }} placeholder="1. e4 e5 (1... c5) 2. Nf3 …" aria-label="PGN to load" />
      </label>
      {games > 1 && (
        <label className="field">
          <span>This PGN has {games} games. Choose which one to load.</span>
          <select className="input" value={gameIndex} onChange={(e) => setGameIndex(Number(e.target.value))} aria-label="Game to load">
            {Array.from({ length: games }, (_, i) => (
              <option key={i} value={i}>
                Game {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="import-actions">
        <button className="btn btn-primary" disabled={!pgnText.trim()} onClick={() => attempt(() => keepHeaders(parsePgn(pgnText, gameIndex)))}>
          Load PGN
        </button>
        <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={16} /> Upload .pgn file
        </button>
        <input ref={fileRef} type="file" accept=".pgn,text/plain,application/x-chess-pgn" hidden onChange={onFile} />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const PALETTE = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p', ''];

function PositionEditor({
  fen,
  onChange,
  onLoad,
  piece,
  onPiece,
}: {
  fen: string;
  onChange: (fen: string) => void;
  onLoad: (fen: string) => void;
  piece: string;
  onPiece: (piece: string) => void;
}) {
  const { settings } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const parts = fen.split(' ');
  const setPart = (i: number, value: string) => {
    const next = [...parts];
    next[i] = value;
    onChange(next.join(' '));
  };
  const castling = parts[2] === '-' ? '' : parts[2];
  const toggleCastle = (flag: string) => {
    const has = castling.includes(flag);
    const next = 'KQkq'
      .split('')
      .filter((f) => (f === flag ? !has : castling.includes(f)))
      .join('');
    setPart(2, next || '-');
  };
  return (
    <div className="import-panel">
      <p className="muted small" style={{ margin: 0 }}>
        Pick a piece, then click squares to place it. Pick the eraser to clear squares.
      </p>
      <div className="editor-palette" role="group" aria-label="Pieces">
        {PALETTE.map((p) => (
          <button
            key={p || 'empty'}
            aria-pressed={piece === p}
            aria-label={p ? pieceName(p) : 'Eraser'}
            onClick={() => onPiece(p)}
          >
            {p ? <PieceIcon piece={p} size={30} style={settings.pieceStyle} /> : <Icon name="close" />}
          </button>
        ))}
      </div>
      <div className="editor-row">
        <div className="segmented">
          {(['w', 'b'] as const).map((side) => (
            <label key={side} className={`segment${parts[1] === side ? ' selected' : ''}`}>
              <input type="radio" name="side" checked={parts[1] === side} onChange={() => setPart(1, side)} />
              {side === 'w' ? 'White to move' : 'Black to move'}
            </label>
          ))}
        </div>
      </div>
      <div className="editor-row">
        {[
          ['K', 'White O-O'],
          ['Q', 'White O-O-O'],
          ['k', 'Black O-O'],
          ['q', 'Black O-O-O'],
        ].map(([flag, label]) => (
          <label key={flag}>
            <input type="checkbox" checked={castling.includes(flag)} onChange={() => toggleCastle(flag)} /> {label}
          </label>
        ))}
      </div>
      <div className="import-actions">
        <button className="btn btn-ghost btn-small" onClick={() => onChange(START_FEN)}>
          Starting position
        </button>
        <button className="btn btn-ghost btn-small" onClick={() => onChange(EMPTY_FEN)}>
          Kings only
        </button>
      </div>
      <button
        className="btn btn-primary"
        onClick={() => {
          try {
            setError(null);
            onLoad(validateFen(sanitiseEp(fen)));
          } catch (e) {
            setError(e instanceof ImportError ? e.message : 'That position is not valid.');
          }
        }}
      >
        Analyse this position
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function pieceName(p: string) {
  const names: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  return `${p === p.toUpperCase() ? 'White' : 'Black'} ${names[p.toLowerCase()]}`;
}

/** The editor always clears the en-passant square, which is rarely meaningful after editing. */
function sanitiseEp(fen: string) {
  const parts = fen.split(' ');
  parts[3] = '-';
  parts[4] = '0';
  parts[5] = parts[5] && Number(parts[5]) > 0 ? parts[5] : '1';
  return parts.join(' ');
}

/** Places (or removes) a piece on a square of a FEN's board, keeping the other fields. */
export function editSquare(fen: string, square: string, piece: string): string {
  const [placement, ...rest] = fen.split(' ');
  const rows = placement.split('/').map((row) => {
    const cells: string[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) cells.push(...Array(Number(ch)).fill(''));
      else cells.push(ch);
    }
    return cells;
  });
  const file = square.charCodeAt(0) - 97;
  const rank = 8 - Number(square[1]);
  rows[rank][file] = rows[rank][file] === piece ? '' : piece;
  const packed = rows
    .map((cells) => {
      let out = '';
      let empty = 0;
      for (const c of cells) {
        if (c) {
          if (empty) out += empty;
          empty = 0;
          out += c;
        } else empty++;
      }
      return out + (empty ? empty : '');
    })
    .join('/');
  return [packed, ...rest].join(' ');
}
