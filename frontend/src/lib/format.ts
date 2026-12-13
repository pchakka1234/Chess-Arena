import type { Color, GameResult, GameView, Termination } from '../api/types';

export const colorName = (c: Color) => (c === 'WHITE' ? 'White' : 'Black');

const TERMINATION_TEXT: Record<Termination, string> = {
  CHECKMATE: 'by checkmate',
  STALEMATE: 'by stalemate',
  INSUFFICIENT_MATERIAL: 'by insufficient material',
  FIVEFOLD_REPETITION: 'by fivefold repetition',
  SEVENTY_FIVE_MOVE_RULE: 'by the 75-move rule',
  THREEFOLD_REPETITION: 'by threefold repetition',
  FIFTY_MOVE_RULE: 'by the 50-move rule',
  RESIGNATION: 'by resignation',
  DRAW_AGREEMENT: 'by agreement',
  TIMEOUT: 'on time',
  TIMEOUT_VS_INSUFFICIENT_MATERIAL: 'timeout vs insufficient material',
};

export function terminationText(t: Termination): string {
  return TERMINATION_TEXT[t];
}

export function resultHeadline(game: Pick<GameView, 'result' | 'white' | 'black'>): string {
  if (!game.result) return '';
  if (game.result === 'DRAW') return 'Draw';
  const winner = game.result === 'WHITE_WIN' ? game.white : game.black;
  return `${winner.name} wins`;
}

export function resultScore(result: GameResult | null): string {
  switch (result) {
    case 'WHITE_WIN':
      return '1–0';
    case 'BLACK_WIN':
      return '0–1';
    case 'DRAW':
      return '½–½';
    default:
      return '*';
  }
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const tenths = Math.floor(clamped / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mmss = `${hours ? String(minutes).padStart(2, '0') : minutes}:${String(seconds).padStart(2, '0')}`;
  return hours ? `${hours}:${mmss}` : mmss;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function timeControlLabel(initialMs: number, incrementMs: number): string {
  const minutes = initialMs / 60000;
  return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)}+${incrementMs / 1000}`;
}

export const MODE_LABEL = { LOCAL: 'Pass and play', COMPUTER: 'vs Computer', ONLINE: 'Online room' } as const;
