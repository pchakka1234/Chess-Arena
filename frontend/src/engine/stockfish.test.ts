import { parseInfo } from './stockfish';

describe('UCI info parsing', () => {
  it('reports scores from White’s point of view', () => {
    const line = 'info depth 12 seldepth 16 multipv 2 score cp 35 nodes 1000 nps 1 time 1 pv e7e5 g1f3';
    expect(parseInfo(line, true)).toMatchObject({ depth: 12, multipv: 2, cp: 35, mate: null, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo(line, false)?.cp).toBe(-35);
  });

  it('parses mate scores and ignores lines without a principal variation', () => {
    expect(parseInfo('info depth 5 multipv 1 score mate 2 pv d8h4', false)?.mate).toBe(-2);
    expect(parseInfo('info depth 5 currmove e2e4 currmovenumber 1', true)).toBeNull();
    expect(parseInfo('bestmove e2e4', true)).toBeNull();
  });
});
