import { describe, expect, it } from 'vitest';
import { classifyMove, formatEval, fromEngineLine, reviewLine, terminalEval, winningChances, type PositionEval } from './review';

const ev = (cp: number, best: string | null = null): PositionEval => ({ cp, mate: null, white: winningChances(cp), best, depth: 12 });

describe('winning chances', () => {
  it('is 50 at equality, symmetric, and saturates', () => {
    expect(winningChances(0)).toBe(50);
    expect(winningChances(300) + winningChances(-300)).toBeCloseTo(100);
    expect(winningChances(5000)).toBe(winningChances(1000));
  });

  it('maps mate scores to certainty for the mating side', () => {
    expect(fromEngineLine({ multipv: 1, depth: 20, cp: null, mate: 3, pv: [] }, null).white).toBe(100);
    expect(fromEngineLine({ multipv: 1, depth: 20, cp: null, mate: -2, pv: [] }, null).white).toBe(0);
  });
});

describe('move classification', () => {
  it('treats the engine move as best even if the evaluation dips', () => {
    expect(classifyMove(ev(50, 'e2e4'), ev(20), 'e2e4', 'w').quality).toBe('best');
  });

  it('measures loss from the mover’s point of view', () => {
    // Black plays a move that takes the position from equal to +4 for White: a blunder for Black.
    expect(classifyMove(ev(0), ev(400), 'a7a6', 'b').quality).toBe('blunder');
    // The same swing is an improvement when White makes it.
    expect(classifyMove(ev(0), ev(400), 'a2a3', 'w').quality).toBe('best');
  });

  it('applies the documented thresholds', () => {
    const q = (to: number) => classifyMove(ev(0), ev(to), 'x', 'w').quality;
    expect(q(-5)).toBe('best');
    expect(q(-50)).toBe('good');
    expect(q(-120)).toBe('inaccuracy');
    expect(q(-250)).toBe('mistake');
    expect(q(-500)).toBe('blunder');
  });

  it('barely penalises moves in already-decided positions', () => {
    expect(classifyMove(ev(900), ev(700), 'x', 'w').quality).not.toBe('mistake');
  });

  it('handles mate and terminal positions', () => {
    const mated = terminalEval('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')!;
    expect(mated.white).toBe(0);
    expect(formatEval(mated)).toBe('#');
    expect(classifyMove(ev(-100), mated, 'd8h4', 'b').quality).toBe('best');
    expect(terminalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')!.white).toBe(50); // stalemate
    expect(terminalEval('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeNull();
  });

  it('reviews a line and skips moves whose evaluations are missing', () => {
    const r = reviewLine(
      [
        { id: 'a', uci: 'e2e4', color: 'w' },
        { id: 'b', uci: 'f7f6', color: 'b' },
      ],
      [ev(20, 'e2e4'), ev(30), undefined],
    );
    expect(r[0]?.quality).toBe('best');
    expect(r[1]).toBeNull();
  });

  it('formats evaluations', () => {
    expect(formatEval({ cp: 123, mate: null })).toBe('+1.2');
    expect(formatEval({ cp: null, mate: -4 })).toBe('-M4');
  });
});
