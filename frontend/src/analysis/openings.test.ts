import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { identify } from './openings';
import bookJson from '../../public/openings.json';


const book = bookJson as unknown as Record<string, [string, string]>;

function fens(sans: string[]) {
  const chess = new Chess();
  const out = [chess.fen()];
  for (const s of sans) {
    chess.move(s);
    out.push(chess.fen());
  }
  return out;
}

describe('opening identification', () => {
  it('names a well-known line with its ECO code', () => {
    expect(identify(book, fens(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']))).toEqual({ eco: 'C60', name: 'Ruy Lopez' });
  });

  it('keeps the last named position when the game leaves the book', () => {
    expect(identify(book, fens(['e4', 'c5', 'a3', 'h6', 'h3']))?.name).toMatch(/^Sicilian Defense/);
  });

  it('recognises transpositions', () => {
    const direct = identify(book, fens(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']));
    const transposed = identify(book, fens(['c4', 'e6', 'Nc3', 'Nf6', 'd4', 'Bb4']));
    expect(direct?.name).toMatch(/Nimzo-Indian/);
    expect(transposed).toEqual(direct);
  });

  it('returns null for the starting position', () => {
    expect(identify(book, fens([]))).toBeNull();
  });
});
