import { formatClock, resultHeadline, timeControlLabel } from './format';

describe('formatting', () => {
  it('formats clocks with tenths under ten seconds', () => {
    expect(formatClock(180_000)).toBe('3:00');
    expect(formatClock(61_200)).toBe('1:02');
    expect(formatClock(9_450)).toBe('0:09.4');
    expect(formatClock(-5)).toBe('0:00.0');
    expect(formatClock(3_725_000)).toBe('1:02:05');
  });

  it('labels time controls', () => {
    expect(timeControlLabel(180_000, 2_000)).toBe('3+2');
    expect(timeControlLabel(900_000, 10_000)).toBe('15+10');
  });

  it('names the winner', () => {
    const players = { white: { name: 'Ana', computer: false, joined: true }, black: { name: 'Ben', computer: false, joined: true } };
    expect(resultHeadline({ ...players, result: 'BLACK_WIN' })).toBe('Ben wins');
    expect(resultHeadline({ ...players, result: 'DRAW' })).toBe('Draw');
  });
});
