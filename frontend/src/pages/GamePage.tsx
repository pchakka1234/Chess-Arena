import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import type { Color, GameView } from '../api/types';
import { reviewLine, terminalEval, type MoveReview } from '../analysis/review';
import { continuationPgn, continuationStart, createTree, hasVariations, isTerminal, mainline, toPgn } from '../analysis/tree';
import { useTree, useTreeKeyboard, useTreeView } from '../analysis/useTree';
import { Board, type BoardArrow } from '../components/Board';
import { EnginePanel } from '../components/analysis/EnginePanel';
import { EvalGraph } from '../components/analysis/EvalGraph';
import { MoveTree } from '../components/analysis/MoveTree';
import { ReviewSummary } from '../components/analysis/ReviewSummary';
import { EvalBar } from '../components/EvalBar';
import { Icon } from '../components/icons/Icon';
import { ConfirmDialog, Modal } from '../components/Modal';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { ReviewControls } from '../components/ReviewControls';
import { engineLevel } from '../engine/levels';
import { useClock } from '../hooks/useClock';
import { useAnalysis, useComputerOpponent, useEngineInstance } from '../hooks/useEngine';
import { useGame } from '../hooks/useGame';
import { useGameReview } from '../hooks/useGameReview';
import { useGameSocket } from '../hooks/useGameSocket';
import { materialFromHistory } from '../lib/chess';
import { downloadText } from '../lib/download';
import { colorName, MODE_LABEL, resultHeadline, resultScore, terminationText, timeControlLabel } from '../lib/format';
import { ANALYSIS_DEPTHS, useSettings } from '../lib/settings';
import { playSound } from '../lib/sounds';

type Confirm = 'resign' | 'draw' | 'claim' | 'clear' | null;

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function GamePage() {
  const { gameId = '' } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { game, receivedAt, loadError, pending, busy, notice, accept, submitMove, act, notify, gameRef } = useGame(gameId);

  // During a live game: the ply being reviewed, remembered with the game length when it was chosen. A new move makes
  // the review stale, so the board returns to the live position by itself.
  const [review, setReview] = useState<{ ply: number; base: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [focus, setFocus] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [showResult, setShowResult] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [copied, setCopied] = useState(false);

  const isOnline = game?.mode === 'ONLINE';
  const finished = game?.status === 'FINISHED';
  const computerColor: Color | null = game?.mode === 'COMPUTER' ? (game.white.computer ? 'WHITE' : 'BLACK') : null;
  const humanColor: Color | null = computerColor ? (computerColor === 'WHITE' ? 'BLACK' : 'WHITE') : null;

  const socket = useGameSocket(gameId, isOnline, useCallback((g: GameView) => accept(g, true), [accept]));
  const { engine, status: engineStatus, restart: restartEngine } = useEngineInstance(game?.mode === 'COMPUTER' || (engineOn && !!finished));
  const totalPly = game?.ply ?? 0;
  const viewPly = review && review.base === totalPly ? review.ply : null;
  const live = viewPly === null;
  const thinking = useComputerOpponent(engine, finished ? null : game, computerColor, game?.computerLevel ?? 1, !!pending, gameRef, submitMove);

  // ----- Post-game analysis: a tree of variations that lives only in this browser tab -----
  const treeKey = finished && game ? `${game.id}:${game.ply}` : 'none';
  const [tree, dispatch] = useTree(treeKey, () =>
    createTree(
      game?.initialFen ?? START_FEN,
      game && finished ? game.moves.map((m) => ({ uci: m.uci, san: m.san, fen: m.fen })) : [],
      true,
    ),
  );
  const view = useTreeView(tree);
  const mainNodes = useMemo(() => mainline(tree), [tree]);
  useTreeKeyboard(dispatch, !!finished);

  // Open a finished game at its final position.
  const openedAtEnd = useRef<string | null>(null);
  useEffect(() => {
    if (finished && openedAtEnd.current !== treeKey) {
      openedAtEnd.current = treeKey;
      dispatch({ type: 'last' });
    }
  }, [finished, treeKey, dispatch]);

  const reviewFens = useMemo(() => [tree.nodes[tree.rootId].fen, ...mainNodes.map((n) => n.fen)], [tree, mainNodes]);
  const gameReview = useGameReview(reviewFens, !!finished);
  const moveReviews = useMemo(
    () => reviewLine(mainNodes.map((n) => ({ id: n.id, uci: n.uci!, color: n.color! })), gameReview.evals),
    [mainNodes, gameReview.evals],
  );
  const reviewsById = useMemo(() => {
    const map: Record<string, MoveReview> = {};
    for (const r of moveReviews) if (r) map[r.nodeId] = r;
    return map;
  }, [moveReviews]);
  // Main-line index of the shown position, or of the main-line move the current variation branches from.
  const mainIndex = useMemo(() => {
    for (let i = view.path.length - 1; i >= 0; i--) if (view.path[i].mainline) return view.path[i].ply;
    return 0;
  }, [view.path]);
  const nextMistake = moveReviews.findIndex((r, i) => i + 1 > mainIndex && !!r && (r.quality === 'mistake' || r.quality === 'blunder'));

  const onFlag = useCallback(() => {
    // Both players' clocks reach zero together, so both browsers report the flag. The one that loses the race gets
    // CONCURRENT_UPDATE even though the game ended correctly; it just loads the finished game instead of showing an error.
    if (game)
      void act((g) =>
        api.flag(g.id).catch((e: unknown) => {
          if (e instanceof ApiError && e.code === 'CONCURRENT_UPDATE') return api.getGame(g.id);
          throw e;
        }),
      );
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

  // Keyboard review during a live game (finished games use the tree's keyboard handling).
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // The promotion picker is a role="dialog" overlay: arrow keys must not change the position behind it.
      if (target.closest('input, textarea, select, dialog[open]') || document.querySelector('[role="dialog"]')) return;
      if (e.key === 'ArrowLeft') select(shownPly - 1);
      else if (e.key === 'ArrowRight') select(shownPly + 1);
      else if (e.key === 'Home') select(0);
      else if (e.key === 'End') select(totalPly);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select, shownPly, totalPly, finished]);

  const liveFen = useMemo(() => {
    if (!game) return '';
    if (live && pending) return pending.fen;
    if (shownPly === 0) return game.initialFen;
    return game.moves[shownPly - 1]?.fen ?? game.fen;
  }, [game, live, pending, shownPly]);
  const displayFen = finished ? view.current.fen : liveFen;

  const depth = ANALYSIS_DEPTHS[settings.analysisSpeed];
  const analysis = useAnalysis(engine, displayFen, engineOn && !!finished && !!displayFen, depth, settings.engineLines);

  const liveMaterial = useMemo(
    () =>
      game && !finished
        ? materialFromHistory(game.initialFen, [...game.moves.slice(0, shownPly).map((m) => m.uci), ...(live && pending ? [pending.uci] : [])])
        : null,
    [game, finished, shownPly, live, pending],
  );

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

  // Live games: only your own colours, on the live position. Finished games: both colours, as analysis.
  const movable: Color[] = finished
    ? ['WHITE', 'BLACK']
    : game.status === 'ACTIVE' && live && !pending && !busy
      ? yourColors.filter((c) => c !== computerColor)
      : [];

  let lastMove: { from: string; to: string } | null;
  let checkColor: Color | null;
  if (finished) {
    lastMove = view.lastMove;
    checkColor = view.checkColor;
  } else {
    const shownMove = shownPly > 0 ? (live && pending ? null : game.moves[shownPly - 1]) : null;
    const lastUci = live && pending ? pending.uci : shownMove?.uci;
    lastMove = lastUci ? { from: lastUci.slice(0, 2), to: lastUci.slice(2, 4) } : null;
    const shownSan = live && pending ? pending.san : shownMove?.san;
    const inCheck = live && !pending ? game.inCheck : !!shownSan && /[+#]$/.test(shownSan);
    checkColor = inCheck ? (displayFen.split(' ')[1] === 'w' ? 'WHITE' : 'BLACK') : null;
  }
  const mat = finished ? view.material : liveMaterial!;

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
      thinking={thinking && c === computerColor}
    />
  );

  const arrows: BoardArrow[] = [];
  if (finished && engineOn && !analysis.terminal) {
    analysis.lines.slice(0, 2).forEach((line, i) => {
      const uci = line.pv[0];
      if (uci) arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4), color: i === 0 ? 'rgba(52, 181, 133, 0.9)' : 'rgba(52, 181, 133, 0.4)' });
    });
  }
  const barLine = finished && engineOn ? (analysis.lines[0] ?? null) : null;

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

  const analysisHeaders = () => ({
    Event: `Chess Arena ${MODE_LABEL[game.mode]} game (analysis)`,
    Site: window.location.origin,
    Date: game.createdAt.slice(0, 10).replace(/-/g, '.'),
    White: game.white.name,
    Black: game.black.name,
    Annotator: 'Chess Arena',
  });

  const exportAnalysis = () => {
    const pgn = toPgn(tree, analysisHeaders(), pgnResult(game.result));
    downloadText(`chess-arena-${game.id.slice(0, 8)}-analysis.pgn`, pgn, 'application/x-chess-pgn');
  };

  // Lines played after the final move go in their own file, starting from the final position.
  const exportContinuation = () => {
    const pgn = continuationPgn(tree, { ...analysisHeaders(), Event: `Chess Arena analysis after the end of the game` });
    if (pgn) downloadText(`chess-arena-${game.id.slice(0, 8)}-continuation.pgn`, pgn, 'application/x-chess-pgn');
  };

  const variations = finished && hasVariations(tree);
  const canBack = finished ? view.current.parentId !== null : shownPly > 0;
  const canForward = finished ? view.current.children.length > 0 : shownPly < totalPly;

  return (
    <main className={`page game-page${focus ? ' focus' : ''}`}>
      <div className="game-layout">
        <section className="board-column" aria-label="Board">
          {playerBar(topColor)}
          <div className="board-row">
            {finished ? (
              <EvalBar line={barLine} terminal={finished && engineOn && displayFen && isTerminal(displayFen) ? terminalEval(displayFen) : null} flipped={orientation === 'BLACK'} />
            ) : (
              // Keeps the board the same size when a game ends and the evaluation bar appears.
              <div className="eval-bar" style={{ visibility: 'hidden' }} aria-hidden="true" />
            )}
            <Board
              fen={displayFen}
              orientation={orientation}
              movableColors={movable}
              lastMove={lastMove}
              checkColor={checkColor}
              onMove={(uci) => (finished ? dispatch({ type: 'play', uci }) : void submitMove(uci))}
              arrows={arrows}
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
              {game.mode === 'COMPUTER' && !finished && engineStatus === 'error' && (
                <p className="form-error" role="alert">
                  Stockfish stopped responding.{' '}
                  <button className="btn btn-ghost btn-small" onClick={restartEngine}>
                    Restart engine
                  </button>
                </p>
              )}
            </div>
            <div className="toolbar">
              {isOnline && (socket.status === 'connecting' || socket.status === 'reconnecting') && (
                <span className="badge badge-warn">
                  <span className="dot pulse" /> Reconnecting…
                </span>
              )}
              {isOnline && socket.status === 'closed' && (
                <span className="badge badge-warn" title="Live updates are off for this game. Reload to try again.">
                  Offline
                </span>
              )}
              {isOnline && socket.status === 'open' && (
                <span className="badge badge-accent" title="Live connection">
                  <span className="dot" /> Live
                </span>
              )}
              <button
                className={`icon-btn focus-toggle${focus ? ' active' : ''}`}
                onClick={() => setFocus((f) => !f)}
                aria-pressed={focus}
                aria-label="Focus mode"
                title="Focus mode: larger board"
              >
                <Icon name={focus ? 'collapse' : 'expand'} />
              </button>
            </div>
          </div>

          {finished && view.opening && (
            <p className="opening-line">
              <Icon name="book" size={15} />
              <span className="eco">{view.opening.eco}</span> {view.opening.name}
            </p>
          )}

          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <button className="icon-btn" aria-label="Dismiss" onClick={() => notify(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}

          {game.status === 'WAITING_FOR_OPPONENT' && (
            <div className="waiting-room">
              <p style={{ margin: 0 }}>Share this code or link with your opponent. The game starts as soon as they join.</p>
              <p className="room-code" aria-label="Room code">
                {game.roomCode}
              </p>
              <div className="copy-row">
                <input className="input" readOnly value={roomLink} aria-label="Invite link" onFocus={(e) => e.target.select()} />
                <button className="btn btn-primary" onClick={copyLink}>
                  <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy link'}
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

          {finished && (
            <EvalGraph
              evals={gameReview.evals}
              reviews={moveReviews}
              current={mainIndex}
              onSelect={(i) => dispatch({ type: 'goto', id: i === 0 ? tree.rootId : mainNodes[i - 1].id })}
              done={gameReview.done}
              total={gameReview.total}
              failed={gameReview.failed}
            />
          )}

          <div className="moves-panel">
            {finished ? (
              <MoveTree tree={tree} dispatch={dispatch} reviews={reviewsById} />
            ) : (
              <MoveList moves={game.moves} shownPly={shownPly} pendingSan={pending?.san ?? null} initialFen={game.initialFen} onSelect={select} />
            )}
          </div>
          {finished ? (
            <ReviewControls
              onFirst={() => dispatch({ type: 'first' })}
              onPrev={() => dispatch({ type: 'back' })}
              onNext={() => dispatch({ type: 'forward' })}
              onLast={() => dispatch({ type: 'last' })}
              canBack={canBack}
              canForward={canForward}
            />
          ) : (
            <ReviewControls
              onFirst={() => select(0)}
              onPrev={() => select(shownPly - 1)}
              onNext={() => select(shownPly + 1)}
              onLast={() => select(totalPly)}
              canBack={canBack}
              canForward={canForward}
            />
          )}
          {!live && game.status === 'ACTIVE' && (
            <p className="muted small review-hint">
              Reviewing move {shownPly}.{' '}
              <button className="link-btn" onClick={() => select(totalPly)}>
                Back to the game
              </button>
            </p>
          )}

          {finished && (
            <>
              <p className="muted small" style={{ margin: 0 }}>
                Move pieces to explore variations. ← → step through moves, ↑ ↓ switch between alternatives. Analysis stays
                in this tab and never changes the saved game.
              </p>
              <div className="toolbar">
                <button className="btn btn-ghost btn-small" disabled={view.current.mainline} onClick={() => dispatch({ type: 'returnToMainline' })}>
                  <Icon name="undo" size={16} /> Return to main line
                </button>
                <button className="btn btn-ghost btn-small" disabled={!variations} onClick={() => setConfirm('clear')}>
                  <Icon name="trash" size={16} /> Clear variations
                </button>
                <button className="btn btn-ghost btn-small" onClick={exportAnalysis}>
                  <Icon name="branch" size={16} /> Export analysis
                </button>
                {continuationStart(tree) && (
                  <button
                    className="btn btn-ghost btn-small"
                    onClick={exportContinuation}
                    title="Lines played after the last move, as a PGN starting from the final position"
                  >
                    <Icon name="download" size={16} /> Export continuation
                  </button>
                )}
              </div>
              <EnginePanel
                enabled={engineOn}
                onToggle={setEngineOn}
                fen={displayFen}
                lines={analysis.lines}
                depth={analysis.depth}
                done={analysis.done}
                terminal={analysis.terminal}
                status={engineStatus}
                onRestart={restartEngine}
                onPlayLine={(ucis) => dispatch({ type: 'playLine', from: tree.currentId, ucis })}
              />
              <ReviewSummary
                reviews={moveReviews}
                whiteName={game.white.name}
                blackName={game.black.name}
                hasNext={nextMistake >= 0}
                onNextMistake={() => nextMistake >= 0 && dispatch({ type: 'goto', id: mainNodes[nextMistake].id })}
              />
            </>
          )}

          <div className="controls">
            {game.status === 'ACTIVE' && isPlayer && (
              <>
                {game.mode !== 'ONLINE' && (
                  <button
                    className="btn btn-ghost"
                    disabled={!game.canUndo || busy || !!pending || thinking}
                    onClick={() => act((g) => api.undo(g.id, g.ply, g.version))}
                  >
                    <Icon name="undo" size={16} /> Undo
                  </button>
                )}
                {game.mode !== 'COMPUTER' && (
                  <button className="btn btn-ghost" disabled={busy || youOffered || opponentOffered} onClick={() => setConfirm('draw')}>
                    <Icon name="handshake" size={16} /> Offer draw
                  </button>
                )}
                {canClaim && (
                  <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirm('claim')}>
                    Claim draw
                  </button>
                )}
                <button className="btn btn-danger-ghost" disabled={busy} onClick={() => setConfirm('resign')}>
                  <Icon name="flag" size={16} /> Resign
                </button>
              </>
            )}
            {finished && game.mode !== 'ONLINE' && (
              <button className="btn btn-primary" onClick={rematch}>
                {game.mode === 'LOCAL' ? 'Rematch (swap colours)' : 'Play again'}
              </button>
            )}
            {finished && isOnline && isPlayer && <OnlineRematch game={game} act={act} />}
            <button className="btn btn-ghost" onClick={() => setFlipped((f) => !f)} title="Flip board">
              <Icon name="flip" size={16} /> Flip board
            </button>
            {finished && (
              <button className="btn btn-ghost" onClick={() => void api.downloadPgn(game.id).catch((e: Error) => notify(e.message))}>
                <Icon name="download" size={16} /> Download PGN
              </button>
            )}
            <Link className="btn btn-ghost" to="/">
              <Icon name="plus" size={16} /> New game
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
            : 'Your opponent can accept or decline. The offer stands until they answer it or make their next move.'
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
      <ConfirmDialog
        open={confirm === 'clear'}
        title="Clear all variations?"
        message="Every line you added will be removed. The game itself is not affected. This cannot be undone."
        confirmLabel="Clear variations"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          dispatch({ type: 'clearVariations' });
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
          <span>{game.white.name}</span>
          <span className="score">{resultScore(game.result)}</span>
          <span>{game.black.name}</span>
        </p>
      </Modal>
    </main>
  );
}

/** Rematch for online games: one player asks, the other accepts or declines; the server enforces both sides. */
function OnlineRematch({ game, act }: { game: GameView; act: (a: (g: GameView) => Promise<GameView>) => Promise<void> }) {
  const navigate = useNavigate();
  const mine = game.yourColors[0];
  const offeredBy = game.rematchOfferedBy;
  useEffect(() => {
    if (game.rematchGameId) navigate(`/game/${game.rematchGameId}`);
  }, [game.rematchGameId, navigate]);
  if (game.rematchGameId) return null;
  if (offeredBy && offeredBy !== mine) {
    return (
      <div className="offer-banner" role="alert" style={{ gridColumn: '1 / -1' }}>
        <span>Your opponent wants a rematch with colours swapped.</span>
        <div className="offer-actions">
          <button className="btn btn-small btn-ghost" onClick={() => act((g) => api.declineRematch(g.id))}>
            Decline
          </button>
          <button className="btn btn-small btn-primary" onClick={() => act((g) => api.requestRematch(g.id))}>
            Accept rematch
          </button>
        </div>
      </div>
    );
  }
  return (
    <button className="btn btn-primary" disabled={offeredBy === mine || game.rematchDeclined} onClick={() => act((g) => api.requestRematch(g.id))}>
      {offeredBy === mine ? 'Rematch requested…' : game.rematchDeclined ? 'Rematch declined' : 'Request rematch'}
    </button>
  );
}

function pgnResult(result: GameView['result']): string {
  return result === 'WHITE_WIN' ? '1-0' : result === 'BLACK_WIN' ? '0-1' : result === 'DRAW' ? '1/2-1/2' : '*';
}

function other(color: Color): Color {
  return color === 'WHITE' ? 'BLACK' : 'WHITE';
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
