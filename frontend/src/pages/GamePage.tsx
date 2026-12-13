import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api/client';
import type { Color, GameView } from '../api/types';
import { Board } from '../components/Board';
import { EvalBar } from '../components/EvalBar';
import { ConfirmDialog, Modal } from '../components/Modal';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { ReviewControls } from '../components/ReviewControls';
import { useClock } from '../hooks/useClock';
import { useAnalysis, useComputerOpponent, useEngineInstance } from '../hooks/useEngine';
import { useGame } from '../hooks/useGame';
import { useGameSocket } from '../hooks/useGameSocket';
import { material, uciLineToSan } from '../lib/chess';
import { colorName, MODE_LABEL, resultHeadline, terminationText, timeControlLabel } from '../lib/format';
import { useSettings } from '../lib/settings';
import { playSound } from '../lib/sounds';
import { engineLevel } from '../engine/levels';

type Confirm = 'resign' | 'draw' | 'claim' | null;

export function GamePage() {
  const { gameId = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { game, receivedAt, loadError, pending, busy, notice, accept, submitMove, act, notify, gameRef } = useGame(gameId);

  // The ply being reviewed, remembered together with the game length when it was chosen. During a live game a new
  // move makes the review stale, so the board returns to the live position by itself.
  const [review, setReview] = useState<{ ply: number; base: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [showResult, setShowResult] = useState(false);
  const [analysisOn, setAnalysisOn] = useState(false);
  const [copied, setCopied] = useState(false);

  const isOnline = game?.mode === 'ONLINE';
  const finished = game?.status === 'FINISHED';
  const computerColor: Color | null = game?.mode === 'COMPUTER' ? (game.white.computer ? 'WHITE' : 'BLACK') : null;
  const humanColor: Color | null = computerColor ? (computerColor === 'WHITE' ? 'BLACK' : 'WHITE') : null;

  const socket = useGameSocket(gameId, isOnline, useCallback((g: GameView) => accept(g, true), [accept]));
  const engine = useEngineInstance(game?.mode === 'COMPUTER' || (analysisOn && !!finished));
  const totalPly = game?.ply ?? 0;
  const viewPly = review && (finished || review.base === totalPly) ? review.ply : null;
  const live = viewPly === null;
  const thinking = useComputerOpponent(
    engine,
    game,
    computerColor,
    game?.computerLevel ?? 1,
    !!pending,
    gameRef,
    submitMove,
  );

  const onFlag = useCallback(() => {
    if (game) void act((g) => api.flag(g.id));
  }, [act, game]);
  const clock = useClock(game, receivedAt, onFlag);

  // Sounds and the result dialog react to changes in the authoritative state.
  const lastSounded = useRef<{ id: string; ply: number; status: string } | null>(null);
  useEffect(() => {
    if (!game) return;
    const prev = lastSounded.current;
    lastSounded.current = { id: game.id, ply: game.ply, status: game.status };
    if (!prev || prev.id !== game.id) return;
    if (game.ply > prev.ply && settings.sound) {
      const san = game.moves[game.moves.length - 1]?.san ?? '';
      playSound(san.includes('+') || san.includes('#') ? 'check' : san.includes('x') ? 'capture' : 'move');
    }
    if (prev.status !== 'FINISHED' && game.status === 'FINISHED') {
      if (settings.sound) setTimeout(() => playSound('end'), 150);
      setShowResult(true);
      setReview(null);
    }
  }, [game, settings.sound]);

  const shownPly = viewPly ?? totalPly;
  const select = useCallback(
    (ply: number) => {
      const clamped = Math.max(0, Math.min(totalPly, ply));
      setReview(clamped === totalPly ? null : { ply: clamped, base: totalPly });
    },
    [totalPly],
  );

  // Keyboard review: arrows step through moves, Home/End jump. Ignored while typing in a field or a dialog is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, dialog[open]')) return;
      if (e.key === 'ArrowLeft') select(shownPly - 1);
      else if (e.key === 'ArrowRight') select(shownPly + 1);
      else if (e.key === 'Home') select(0);
      else if (e.key === 'End') select(totalPly);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select, shownPly, totalPly]);

  const displayFen = useMemo(() => {
    if (!game) return '';
    if (live && pending) return pending.fen;
    if (shownPly === 0) return game.initialFen;
    return game.moves[shownPly - 1]?.fen ?? game.fen;
  }, [game, live, pending, shownPly]);

  const analysis = useAnalysis(engine, displayFen, analysisOn && !!finished && !!displayFen);

  if (loadError) {
    return (
      <main className="page center-page">
        <div className="empty-state">
          <h1>{loadError.status === 404 ? 'Game not found' : 'Could not load this game'}</h1>
          <p>{loadError.status === 404 ? 'The link may be wrong, or the game no longer exists.' : loadError.message}</p>
          <Link className="btn btn-primary" to="/">
            Back to home
          </Link>
        </div>
      </main>
    );
  }
  if (!game) {
    return (
      <main className="page center-page" aria-busy="true">
        <div className="spinner" aria-label="Loading game" />
      </main>
    );
  }

  const yourColors = game.yourColors;
  const singleSeat: Color | null = yourColors.length === 1 ? yourColors[0] : null;
  const baseOrientation: Color = humanColor ?? singleSeat ?? 'WHITE';
  const orientation: Color = flipped ? (baseOrientation === 'WHITE' ? 'BLACK' : 'WHITE') : baseOrientation;
  const topColor: Color = orientation === 'WHITE' ? 'BLACK' : 'WHITE';
  const bottomColor: Color = orientation;

  const movable: Color[] =
    game.status === 'ACTIVE' && live && !pending && !busy
      ? yourColors.filter((c) => c !== computerColor)
      : [];

  const shownMove = shownPly > 0 ? (live && pending ? null : game.moves[shownPly - 1]) : null;
  const lastUci = live && pending ? pending.uci : shownMove?.uci;
  const lastMove = lastUci ? { from: lastUci.slice(0, 2), to: lastUci.slice(2, 4) } : null;
  const shownSideToMove: Color = displayFen.split(' ')[1] === 'w' ? 'WHITE' : 'BLACK';
  const shownSan = live && pending ? pending.san : shownMove?.san;
  const inCheck = live && !pending ? game.inCheck : !!shownSan && /[+#]$/.test(shownSan);
  const mat = material(displayFen);

  const actingColor: Color | undefined = game.mode === 'LOCAL' ? game.sideToMove : undefined;
  const opponentOffered =
    game.drawOfferedBy !== null && game.status === 'ACTIVE' && (game.mode === 'LOCAL' || !yourColors.includes(game.drawOfferedBy));
  const youOffered = isOnline && game.drawOfferedBy !== null && yourColors.includes(game.drawOfferedBy);
  const canClaim = game.threefoldClaimable || game.fiftyMoveClaimable;
  const isPlayer = yourColors.length > 0;
  const roomLink = game.roomCode ? `${window.location.origin}/join/${game.roomCode}` : '';

  const statusLine = (() => {
    if (game.status === 'WAITING_FOR_OPPONENT') return 'Waiting for an opponent to join';
    if (finished) return `${resultHeadline(game)} ${game.termination ? terminationText(game.termination) : ''}`;
    if (thinking) return 'Stockfish is thinking…';
    const side = colorName(game.sideToMove);
    if (isOnline && singleSeat) return game.sideToMove === singleSeat ? 'Your move' : "Opponent's move";
    return `${side} to move${game.inCheck ? ' · Check' : ''}`;
  })();

  const clockFor = (c: Color) => (game.clock ? (c === 'WHITE' ? clock.whiteMs : clock.blackMs) : null);
  const playerBar = (c: Color) => (
    <PlayerBar
      player={c === 'WHITE' ? game.white : game.black}
      color={c}
      captured={c === 'WHITE' ? mat.capturedByWhite : mat.capturedByBlack}
      advantage={c === 'WHITE' ? mat.advantage : -mat.advantage}
      clockMs={clockFor(c)}
      clockRunning={clock.running === c}
      toMove={game.status === 'ACTIVE' && game.sideToMove === c}
      online={isOnline && socket.presence ? (c === 'WHITE' ? socket.presence.white : socket.presence.black) : undefined}
    />
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(roomLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Copy failed. Select the link and copy it manually.');
    }
  };

  const rematch = async () => {
    try {
      const timeControl = game.clock
        ? { initialSeconds: game.clock.initialMs / 1000, incrementSeconds: game.clock.incrementMs / 1000 }
        : null;
      const next =
        game.mode === 'COMPUTER'
          ? await api.createGame({
              mode: 'COMPUTER',
              playerName: humanColor === 'WHITE' ? game.white.name : game.black.name,
              color: humanColor ?? 'WHITE',
              computerLevel: game.computerLevel ?? 1,
              timeControl,
            })
          : await api.createGame({ mode: 'LOCAL', whiteName: game.black.name, blackName: game.white.name, timeControl });
      setShowResult(false);
      navigate(`/game/${next.id}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not start a new game');
    }
  };

  return (
    <main className="page game-page">
      <div className="game-layout">
        <section className="board-column" aria-label="Board">
          {playerBar(topColor)}
          <div className="board-row">
            {finished && analysisOn && <EvalBar line={analysis.lines[0] ?? null} flipped={orientation === 'BLACK'} />}
            <Board
              fen={displayFen}
              orientation={orientation}
              movableColors={movable}
              lastMove={lastMove}
              checkColor={inCheck ? shownSideToMove : null}
              onMove={(uci) => void submitMove(uci)}
              arrows={
                finished && analysisOn && analysis.lines[0]?.pv[0]
                  ? [{ from: analysis.lines[0].pv[0].slice(0, 2), to: analysis.lines[0].pv[0].slice(2, 4) }]
                  : []
              }
            />
          </div>
          {playerBar(bottomColor)}
        </section>

        <aside className="side-panel" aria-label="Game information">
          <div className="panel-header">
            <div>
              <p className="eyebrow">
                {MODE_LABEL[game.mode]}
                {game.mode === 'COMPUTER' && game.computerLevel ? ` · ${engineLevel(game.computerLevel).label}` : ''}
                {game.clock ? ` · ${timeControlLabel(game.clock.initialMs, game.clock.incrementMs)}` : ' · Untimed'}
              </p>
              <p className={`status-line${finished ? ' finished' : ''}`} role="status" aria-live="polite">
                {statusLine}
              </p>
            </div>
            {isOnline && socket.status !== 'open' && <span className="badge badge-warn">Reconnecting…</span>}
          </div>

          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <button className="icon-btn" aria-label="Dismiss" onClick={() => notify(null)}>
                ✕
              </button>
            </div>
          )}

          {game.status === 'WAITING_FOR_OPPONENT' && (
            <div className="waiting-room">
              <p>Share this code or link with your opponent. The game starts as soon as they join.</p>
              <p className="room-code" aria-label="Room code">
                {game.roomCode}
              </p>
              <div className="copy-row">
                <input className="input" readOnly value={roomLink} aria-label="Invite link" onFocus={(e) => e.target.select()} />
                <button className="btn btn-primary" onClick={copyLink}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </div>
          )}

          {opponentOffered && (
            <div className="offer-banner" role="alert">
              <span>
                {colorName(game.drawOfferedBy!)} offers a draw
                {game.mode === 'LOCAL' ? `. ${colorName(game.drawOfferedBy === 'WHITE' ? 'BLACK' : 'WHITE')}, do you accept?` : '.'}
              </span>
              <div className="offer-actions">
                <button
                  className="btn btn-small btn-ghost"
                  onClick={() => act((g) => api.declineDraw(g.id, game.mode === 'LOCAL' ? other(g.drawOfferedBy!) : undefined))}
                >
                  Decline
                </button>
                <button
                  className="btn btn-small btn-primary"
                  onClick={() => act((g) => api.acceptDraw(g.id, game.mode === 'LOCAL' ? other(g.drawOfferedBy!) : undefined))}
                >
                  Accept
                </button>
              </div>
            </div>
          )}
          {youOffered && <p className="muted small">Draw offer sent. Waiting for your opponent.</p>}

          <div className="moves-panel">
            <MoveList
              moves={game.moves}
              shownPly={shownPly}
              pendingSan={pending?.san ?? null}
              initialFen={game.initialFen}
              onSelect={select}
            />
          </div>
          <ReviewControls shownPly={shownPly} lastPly={totalPly} onSelect={select} />
          {!live && game.status === 'ACTIVE' && (
            <p className="muted small review-hint">
              Reviewing move {shownPly}. <button className="link-btn" onClick={() => select(totalPly)}>Back to the game</button>
            </p>
          )}

          {finished && (
            <div className="analysis-panel">
              <div className="analysis-header">
                <h2>Engine analysis</h2>
                <label className="switch">
                  <input type="checkbox" checked={analysisOn} onChange={(e) => setAnalysisOn(e.target.checked)} />
                  <span>{analysisOn ? 'On' : 'Off'}</span>
                </label>
              </div>
              {analysisOn && (
                <div className="engine-lines" aria-live="polite">
                  {analysis.lines.length === 0 && <p className="muted small">Analysing…</p>}
                  {analysis.lines.map((line) => (
                    <div key={line.multipv} className="engine-line">
                      <span className="engine-score">
                        {line.mate != null ? `#${line.mate}` : ((line.cp ?? 0) > 0 ? '+' : '') + ((line.cp ?? 0) / 100).toFixed(2)}
                      </span>
                      <span className="engine-pv">{uciLineToSan(displayFen, line.pv).join(' ')}</span>
                    </div>
                  ))}
                  {analysis.depth > 0 && <p className="muted small">Stockfish 19 lite · depth {analysis.depth}</p>}
                </div>
              )}
            </div>
          )}

          <div className="controls">
            <button className="btn btn-ghost" onClick={() => setFlipped((f) => !f)} title="Flip board">
              Flip board
            </button>
            {game.status === 'ACTIVE' && isPlayer && (
              <>
                {game.mode !== 'ONLINE' && (
                  <button
                    className="btn btn-ghost"
                    disabled={!game.canUndo || busy || !!pending || thinking}
                    onClick={() => act((g) => api.undo(g.id, g.ply))}
                  >
                    Undo
                  </button>
                )}
                {game.mode !== 'COMPUTER' && (
                  <button className="btn btn-ghost" disabled={busy || youOffered || opponentOffered} onClick={() => setConfirm('draw')}>
                    Offer draw
                  </button>
                )}
                {canClaim && (
                  <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirm('claim')}>
                    Claim draw
                  </button>
                )}
                <button className="btn btn-danger-ghost" disabled={busy} onClick={() => setConfirm('resign')}>
                  Resign
                </button>
              </>
            )}
            {finished && (
              <>
                <a className="btn btn-ghost" href={api.pgnUrl(game.id)} download>
                  Download PGN
                </a>
                {game.mode !== 'ONLINE' && (
                  <button className="btn btn-primary" onClick={rematch}>
                    {game.mode === 'LOCAL' ? 'Rematch (swap colours)' : 'Play again'}
                  </button>
                )}
              </>
            )}
            <Link className="btn btn-ghost" to="/">
              New game
            </Link>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirm === 'resign'}
        title="Resign this game?"
        message={
          game.mode === 'LOCAL'
            ? `${colorName(game.sideToMove)} resigns and ${colorName(other(game.sideToMove))} wins.`
            : 'Your opponent will be awarded the win.'
        }
        confirmLabel="Resign"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void act((g) => api.resign(g.id, actingColor));
        }}
      />
      <ConfirmDialog
        open={confirm === 'draw'}
        title="Offer a draw?"
        message={
          game.mode === 'LOCAL'
            ? `${colorName(game.sideToMove)} offers a draw. ${colorName(other(game.sideToMove))} can accept or decline.`
            : 'Your opponent can accept or decline. The offer lapses when a move is played.'
        }
        confirmLabel="Offer draw"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void act((g) => api.offerDraw(g.id, actingColor));
        }}
      />
      <ConfirmDialog
        open={confirm === 'claim'}
        title="Claim a draw?"
        message={
          game.threefoldClaimable
            ? 'This position has occurred three times. Claiming ends the game as a draw.'
            : 'Fifty moves have been played by each side without a capture or pawn move. Claiming ends the game as a draw.'
        }
        confirmLabel="Claim draw"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void act((g) => api.claimDraw(g.id));
        }}
      />

      <Modal
        open={showResult && finished}
        title={resultHeadline(game)}
        onClose={() => setShowResult(false)}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => setShowResult(false)}>
              Review game
            </button>
            {game.mode !== 'ONLINE' ? (
              <button className="btn btn-primary" onClick={rematch}>
                {game.mode === 'LOCAL' ? 'Rematch' : 'Play again'}
              </button>
            ) : (
              <Link className="btn btn-primary" to="/">
                New game
              </Link>
            )}
          </>
        }
      >
        <p className="result-reason">{game.termination ? capitalise(terminationText(game.termination)) : ''}</p>
        <p className="result-score">
          {game.white.name} {game.result === 'WHITE_WIN' ? '1' : game.result === 'DRAW' ? '½' : '0'} –{' '}
          {game.result === 'BLACK_WIN' ? '1' : game.result === 'DRAW' ? '½' : '0'} {game.black.name}
        </p>
      </Modal>
    </main>
  );
}

function other(color: Color): Color {
  return color === 'WHITE' ? 'BLACK' : 'WHITE';
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
