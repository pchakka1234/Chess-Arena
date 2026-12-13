import { useEffect, useState } from 'react';
import type { Color, GameView } from '../api/types';
import { StockfishEngine, type EngineLine } from '../engine/stockfish';

/** One engine worker per game page, created lazily and terminated when the page unmounts. */
export function useEngineInstance(needed: boolean) {
  const [engine, setEngine] = useState<StockfishEngine | null>(null);
  useEffect(() => {
    if (!needed) return;
    const instance = new StockfishEngine();
    // The worker is an external resource tied to this effect's lifetime, so it is created and published here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEngine(instance);
    return () => {
      instance.terminate();
      setEngine(null);
    };
  }, [needed]);
  return engine;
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
    engine
      .bestMove(fen, level)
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
      void engine.stop();
    };
  }, [shouldMove, engine, fen, ply, gameId, level, gameRef, submitMove]);

  return shouldMove && doneKey !== `${gameId}:${ply}`;
}

/** Runs full-strength analysis on a position while enabled. */
export function useAnalysis(engine: StockfishEngine | null, fen: string, enabled: boolean) {
  const [result, setResult] = useState<{ fen: string; lines: EngineLine[] }>({ fen: '', lines: [] });

  useEffect(() => {
    if (!enabled || !engine) return;
    let cancelled = false;
    void engine.analyze(fen, 18, 3, (update) => {
      if (!cancelled) setResult({ fen, lines: update });
    });
    return () => {
      cancelled = true;
      void engine.stop();
    };
  }, [engine, fen, enabled]);

  const lines = enabled && result.fen === fen ? result.lines : [];
  return { lines, depth: lines[0]?.depth ?? 0 };
}
