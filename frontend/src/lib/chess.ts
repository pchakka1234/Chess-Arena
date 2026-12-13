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
const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const ORDER = ['q', 'r', 'b', 'n', 'p'];

export interface Material {
  /** Pieces White has captured (i.e. missing black pieces), most valuable first, as FEN letters. */
  capturedByWhite: string[];
  capturedByBlack: string[];
  /** Positive when White is ahead. */
  advantage: number;
}

/**
 * Captured pieces derived from the position. Promotions are handled by treating a promoted piece as replacing a pawn,
 * which keeps the display sensible without needing the move list.
 */
export function material(fen: string): Material {
  const placement = fen.split(' ')[0];
  const counts: Record<string, number> = {};
  for (const ch of placement) {
    if (/[pnbrqkPNBRQK]/.test(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  const missing = (side: 'w' | 'b') => {
    const letter = (p: string) => (side === 'w' ? p.toUpperCase() : p);
    let extraPromoted = 0;
    const result: string[] = [];
    for (const p of ORDER) {
      const have = counts[letter(p)] ?? 0;
      const start = START_COUNTS[p];
      if (p !== 'p' && have > start) extraPromoted += have - start;
      if (p === 'p') {
        const lost = Math.max(0, start - have - extraPromoted);
        for (let i = 0; i < lost; i++) result.push(letter(p));
      } else {
        for (let i = 0; i < Math.max(0, start - have); i++) result.push(letter(p));
      }
    }
    return result;
  };
  const score = (upper: boolean) =>
    Object.entries(counts)
      .filter(([k]) => (k === k.toUpperCase()) === upper)
      .reduce((sum, [k, n]) => sum + VALUES[k.toLowerCase()] * n, 0);
  return {
    capturedByWhite: missing('b'),
    capturedByBlack: missing('w'),
    advantage: score(true) - score(false),
  };
}
