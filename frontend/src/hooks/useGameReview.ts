import { useEffect, useMemo, useState } from 'react';
import { fromEngineLine, terminalEval, type PositionEval } from '../analysis/review';
import { useEngineInstance } from './useEngine';

/** Depth used for the whole-game review: quick enough for a full game, deep enough to spot real mistakes. */
export const REVIEW_DEPTH = 12;

const memory = new Map<string, PositionEval>();
const STORAGE_PREFIX = 'chess-arena.eval.';

function cached(fen: string): PositionEval | undefined {
  const hit = memory.get(fen);
  if (hit) return hit;
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + REVIEW_DEPTH + fen);
    if (raw) {
      const parsed = JSON.parse(raw) as PositionEval;
      memory.set(fen, parsed);
      return parsed;
    }
  } catch {
    /* storage unavailable or full: memory cache only */
  }
  return undefined;
}

function store(fen: string, value: PositionEval) {
  memory.set(fen, value);
  try {
    sessionStorage.setItem(STORAGE_PREFIX + REVIEW_DEPTH + fen, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/**
 * Evaluates every position of the game in the background with its own engine worker, so interactive analysis on the
 * main engine is never blocked or delayed. Results are cached per position (memory and session storage), so
 * revisiting a game or switching tabs does not redo the work.
 */
export function useGameReview(fens: string[], enabled: boolean) {
  const key = fens.join('|');
  const [version, setVersion] = useState(0);
  const missing = useMemo(() => (enabled ? fens.filter((f) => !cached(f) && !terminalEval(f)) : []), [enabled, key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Recomputed after every stored result (version changes), so the worker is released once the review is complete.
  const pending = enabled && version >= 0 && missing.some((f) => !cached(f));
  const { engine, status } = useEngineInstance(pending);

  useEffect(() => {
    if (!engine || missing.length === 0) return;
    let cancelled = false;
    let handle: { cancel(): void } | null = null;
    (async () => {
      for (const fen of missing) {
        if (cancelled) return;
        if (cached(fen)) continue;
        const search = engine.evaluate(fen, REVIEW_DEPTH);
        handle = search;
        const result = await search.result;
        if (cancelled) return;
        if (result) {
          store(fen, fromEngineLine(result.line, result.best));
          setVersion((v) => v + 1);
        }
      }
    })();
    return () => {
      cancelled = true;
      handle?.cancel();
    };
  }, [engine, missing]);

  const evals = useMemo(
    () => fens.map((f) => terminalEval(f) ?? cached(f)),
    [key, version], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const done = evals.filter(Boolean).length;
  return { evals, done, total: fens.length, failed: status === 'error', complete: done === fens.length };
}
