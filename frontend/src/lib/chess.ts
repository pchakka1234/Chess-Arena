import { Chess, type Square } from 'chess.js';
import type { Color } from '../api/types';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface LocalMove {
  fen: string;
  san: string;
  uci: string;
  captured: boolean;
  check: boolean;
}

/**
 * chess.js is used on the client only for instant feedback: highlighting legal targets and showing a move before the
 * server confirms it. The server's answer always replaces whatever we predicted here.
 */
function load(fen: string): Chess {
  return new Chess(fen);
}

export function legalTargets(fen: string, from: string): { to: string; capture: boolean }[] {
  try {
    return load(fen)
      .moves({ square: from as Square, verbose: true })
      .map((m) => ({ to: m.to, capture: m.isCapture() || m.isEnPassant() }));
  } catch {
    return [];
  }
}

export function needsPromotion(fen: string, from: string, to: string): boolean {
  try {
    return load(fen)
      .moves({ square: from as Square, verbose: true })
      .some((m) => m.to === to && m.isPromotion());
  } catch {
    return false;
  }
}

export function tryMove(fen: string, from: string, to: string, promotion?: PromotionPiece): LocalMove | null {
  const chess = load(fen);
  try {
    const move = chess.move({ from, to, promotion });
    return {
      fen: chess.fen(),
      san: move.san,
      uci: from + to + (move.promotion ?? ''),
      captured: Boolean(move.captured),
      check: chess.inCheck(),
    };
  } catch {
    return null;
  }
}

export function pieceColorAt(fen: string, square: string): Color | null {
  const piece = load(fen).get(square as Square);
  if (!piece) return null;
  return piece.color === 'w' ? 'WHITE' : 'BLACK';
}

export function kingSquare(fen: string, color: Color): string | null {
  const board = load(fen).board();
  for (const row of board) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === (color === 'WHITE' ? 'w' : 'b')) return cell.square;
    }
  }
  return null;
}

/** Converts a UCI principal variation into SAN, stopping at the first move that does not apply. */
export function uciLineToSan(fen: string, uciMoves: string[], limit = 8): string[] {
  const chess = load(fen);
  const sans: string[] = [];
  for (const uci of uciMoves.slice(0, limit)) {
    try {
      sans.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return sans;
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER = ['q', 'r', 'b', 'n', 'p'];

export interface Material {
  /** Pieces White has captured, most valuable first, as FEN letters of the captured (black) pieces. */
  capturedByWhite: string[];
  capturedByBlack: string[];
  /** Material on the board, positive when White is ahead. Promotions count as the promoted piece. */
  advantage: number;
}

/**
 * Captured pieces taken from the move history (replaying the UCI moves), so promotions and unusual start positions
 * are reported correctly. The material balance is counted from the final position.
 */
export function materialFromHistory(initialFen: string, uciMoves: string[]): Material {
  const chess = load(initialFen);
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  for (const uci of uciMoves) {
    let move;
    try {
      move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    if (move.captured) {
      if (move.color === 'w') capturedByWhite.push(move.captured);
      else capturedByBlack.push(move.captured.toUpperCase());
    }
  }
  const byValue = (a: string, b: string) => ORDER.indexOf(a.toLowerCase()) - ORDER.indexOf(b.toLowerCase());
  return {
    capturedByWhite: capturedByWhite.sort(byValue),
    capturedByBlack: capturedByBlack.sort(byValue),
    advantage: materialBalance(chess.fen()),
  };
}

/** White's material minus Black's, in pawns. */
export function materialBalance(fen: string): number {
  let sum = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUES[ch.toLowerCase()];
    if (v !== undefined) sum += ch === ch.toUpperCase() ? v : -v;
  }
  return sum;
}
