import { Chess } from 'chess.js';
import type { EngineLine } from '../engine/stockfish';

/**
 * Post-game review maths: evaluation of each position, the "expected score" curve, and move classifications.
 *
 * Evaluations are converted to White's winning chances (0 to 100) with the logistic curve Lichess publishes for
 * Stockfish centipawns. Working in winning chances rather than raw centipawns means a 300cp swing in a lost position
 * counts for little, while the same swing in a balanced position is a real mistake. Mate scores map to 0 or 100.
 */
export interface PositionEval {
  /** Centipawns from White's point of view, or null for mate / terminal positions. */
  cp: number | null;
  /** Mate distance from White's point of view; 0 means the side to move is already mated. */
  mate: number | null;
  /** White's winning chances, 0 to 100. */
  white: number;
  /** Engine's best move from this position (UCI), if any. */
  best: string | null;
  depth: number;
}

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** Thresholds, in percentage points of winning chances lost by the side that moved. */
export const QUALITY_THRESHOLDS = { good: 2, inaccuracy: 10, mistake: 20, blunder: 30 } as const;

export const QUALITY_LABEL: Record<MoveQuality, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export const QUALITY_SYMBOL: Record<MoveQuality, string> = {
  best: '★',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

export function winningChances(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/** Converts an engine line (White's point of view) into a position evaluation. */
export function fromEngineLine(line: EngineLine, best: string | null): PositionEval {
  if (line.mate !== null) {
    return { cp: null, mate: line.mate, white: line.mate > 0 ? 100 : 0, best, depth: line.depth };
  }
  const cp = line.cp ?? 0;
  return { cp, mate: null, white: winningChances(cp), best, depth: line.depth };
}

/** Evaluations for positions where the game is over, which the engine reports without a line. */
export function terminalEval(fen: string): PositionEval | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  if (chess.isCheckmate()) {
    const whiteMated = chess.turn() === 'w';
    return { cp: null, mate: 0, white: whiteMated ? 0 : 100, best: null, depth: 0 };
  }
  if (chess.isDraw() || chess.isStalemate()) return { cp: 0, mate: null, white: 50, best: null, depth: 0 };
  return null;
}

/**
 * Classifies a move from the mover's point of view: how many points of winning chances it gave away compared with
 * the position before it. Playing the engine's top choice is always "best".
 */
export function classifyMove(before: PositionEval, after: PositionEval, uci: string, mover: 'w' | 'b'): { quality: MoveQuality; loss: number } {
  const own = (e: PositionEval) => (mover === 'w' ? e.white : 100 - e.white);
  const loss = Math.max(0, own(before) - own(after));
  if (before.best && before.best === uci) return { quality: 'best', loss };
  if (loss < QUALITY_THRESHOLDS.good) return { quality: 'best', loss };
  if (loss < QUALITY_THRESHOLDS.inaccuracy) return { quality: 'good', loss };
  if (loss < QUALITY_THRESHOLDS.mistake) return { quality: 'inaccuracy', loss };
  if (loss < QUALITY_THRESHOLDS.blunder) return { quality: 'mistake', loss };
  return { quality: 'blunder', loss };
}

export function formatEval(e: Pick<PositionEval, 'cp' | 'mate'>): string {
  if (e.mate !== null) return e.mate === 0 ? '#' : `${e.mate > 0 ? '' : '-'}M${Math.abs(e.mate)}`;
  const cp = e.cp ?? 0;
  return `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
}

export interface MoveReview {
  nodeId: string;
  quality: MoveQuality;
  loss: number;
  color: 'w' | 'b';
}

/** Reviews a line of moves given the evaluation of every position on it (index 0 is the starting position). */
export function reviewLine(
  moves: { id: string; uci: string; color: 'w' | 'b' }[],
  evals: (PositionEval | undefined)[],
): (MoveReview | null)[] {
  return moves.map((m, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    if (!before || !after) return null;
    const { quality, loss } = classifyMove(before, after, m.uci, m.color);
    return { nodeId: m.id, quality, loss, color: m.color };
  });
}
