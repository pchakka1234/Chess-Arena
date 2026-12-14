import { useCallback, useEffect, useState } from 'react';
import type { Color, GameView } from '../api/types';
import { StockfishEngine, type EngineLine, type EngineStatus } from '../engine/stockfish';
import { isTerminal } from '../analysis/tree';

/**
 * One engine worker per consumer, created lazily and terminated when no longer needed or on unmount.
 * Returns the engine with its status, so screens can show loading and failure states.
 */
export function useEngineInstance(needed: boolean) {
  const [state, setState] = useState<{ engine: StockfishEngine | null; status: EngineStatus }>({ engine: null, status: 'loading' });
  // Bumped by restart(): the effect below then tears down the failed worker and starts a fresh one.
  const [attempt, setAttempt] = useState(0);
  const restart = useCallback(() => setAttempt((a) => a + 1), []);
  useEffect(() => {
    if (!needed) return;
    let instance: StockfishEngine;
    try {
      instance = new StockfishEngine();
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ engine: null, status: 'error' });
      return;
    }
    instance.onStatus = (status) => setState({ engine: instance, status });
    // The worker is an external resource tied to this effect's lifetime, so it is created and published here.
    setState({ engine: instance, status: instance.status });
    return () => {
      instance.onStatus = undefined;
      instance.terminate();
      setState({ engine: null, status: 'loading' });
    };
  }, [needed, attempt]);
  return { ...state, restart };
}

/**
 * Plays the computer's moves. Each search remembers the game id and ply it was started for; if the game has moved on
 * (undo, resignation, a new game) by the time Stockfish answers, the answer is discarded. The backend validates the
 * submitted move like any other and rejects it if the position is stale.
 */
export function useComputerOpponent(
  engine: StockfishEngine | null,
  game: GameView | null,
  computerColor: Color | null,
  level: number,
  paused: boolean,
  gameRef: React.RefObject<GameView | null>,
  submitMove: (uci: string) => Promise<boolean>,
) {
  // Key of the last position the engine finished with; "thinking" is derived from it rather than set in the effect.
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const shouldMove =
    !!engine && !!game && !!computerColor && !paused && game.status === 'ACTIVE' && game.sideToMove === computerColor;
  const fen = game?.fen;
  const ply = game?.ply;
  const gameId = game?.id;

  useEffect(() => {
    if (!shouldMove || !engine || !fen || ply === undefined) return;
    let cancelled = false;
    const key = `${gameId}:${ply}`;
    const started = Date.now();
    const search = engine.bestMove(fen, level);
    search.result
      .then(async (move) => {
        // A short minimum delay keeps very fast replies from feeling abrupt.
        const wait = Math.max(0, 350 - (Date.now() - started));
        await new Promise((r) => setTimeout(r, wait));
        const current = gameRef.current;
        if (cancelled || !move || !current || current.id !== gameId || current.ply !== ply || current.status !== 'ACTIVE') return;
        await submitMove(move);
      })
      .finally(() => {
        if (!cancelled) setDoneKey(key);
      });
    return () => {
      cancelled = true;
      search.cancel();
    };
  }, [shouldMove, engine, fen, ply, gameId, level, gameRef, submitMove]);

  return shouldMove && doneKey !== `${gameId}:${ply}`;
}

/**
 * Runs full-strength analysis on the shown position while enabled. Only the latest position is ever searched (see
 * StockfishEngine); results are stored with the request they belong to, so a stale result is never displayed.
 */
export function useAnalysis(engine: StockfishEngine | null, fen: string, enabled: boolean, depth = 18, multiPv = 3) {
  const [result, setResult] = useState<{ key: string; lines: EngineLine[]; done: boolean }>({ key: '', lines: [], done: false });
  const terminal = enabled && !!fen && isTerminal(fen);
  const key = `${fen}|${depth}|${multiPv}`;

  useEffect(() => {
    if (!enabled || !engine || !fen || terminal) return;
    const search = engine.analyze(fen, depth, multiPv, (update) => setResult({ key, lines: update, done: false }));
    void search.result.then((best) => {
      if (best !== null) setResult((r) => (r.key === key ? { ...r, done: true } : r));
    });
    return () => search.cancel();
  }, [engine, fen, enabled, depth, multiPv, terminal, key]);

  const current = enabled && result.key === key ? result : null;
  const lines = current?.lines ?? [];
  return { lines, depth: lines[0]?.depth ?? 0, done: current?.done ?? false, terminal, targetDepth: depth };
}
