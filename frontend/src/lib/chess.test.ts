import { legalTargets, materialFromHistory, needsPromotion, tryMove, uciLineToSan } from './chess';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('client-side move preview', () => {
  it('lists legal targets for a piece and nothing for an empty square', () => {
    expect(legalTargets(START, 'g1').map((t) => t.to).sort()).toEqual(['f3', 'h3']);
    expect(legalTargets(START, 'e4')).toEqual([]);
  });

  it('detects promotions and previews the chosen piece', () => {
    const fen = '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    expect(needsPromotion(fen, 'a7', 'a8')).toBe(true);
    expect(needsPromotion(START, 'e2', 'e4')).toBe(false);
    expect(tryMove(fen, 'a7', 'b8', 'n')?.san).toBe('axb8=N');
  });

  it('rejects illegal moves', () => {
    expect(tryMove(START, 'e2', 'e5')).toBeNull();
  });

  it('converts engine lines to SAN and stops at an invalid move', () => {
    expect(uciLineToSan(START, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']);
    expect(uciLineToSan(START, ['e2e4', 'e2e4'])).toEqual(['e4']);
  });
});

describe('materialFromHistory', () => {
  it('is level at the start', () => {
    expect(materialFromHistory(START, [])).toEqual({ capturedByWhite: [], capturedByBlack: [], advantage: 0 });
  });

  it('lists captures from the moves, most valuable first', () => {
    // 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxa2? 4. Rxa2
    const m = materialFromHistory(START, ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a2', 'a1a2']);
    expect(m.capturedByWhite).toEqual(['q', 'p']);
    expect(m.capturedByBlack).toEqual(['P', 'P']);
    expect(m.advantage).toBe(8);
  });

  it('counts a capture by a promoting pawn and the promoted piece', () => {
    // White pawn on b7 takes the rook on a8 and promotes to a knight.
    const fen = 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1';
    const m = materialFromHistory(fen, ['b7a8n']);
    expect(m.capturedByWhite).toEqual(['r']);
    expect(m.capturedByBlack).toEqual([]);
    expect(m.advantage).toBe(3);
  });

  it('records en passant as a pawn capture', () => {
    const m = materialFromHistory(START, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(m.capturedByWhite).toEqual(['p']);
  });
});
