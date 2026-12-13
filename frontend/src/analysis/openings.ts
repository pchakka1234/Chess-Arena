import { useEffect, useState } from 'react';

export interface Opening {
  eco: string;
  name: string;
}

type Book = Record<string, [string, string]>;

let book: Promise<Book> | null = null;

/** Loads the opening book once, on first use (about 60 KB gzipped). */
export function loadBook(fetcher: typeof fetch = fetch): Promise<Book> {
  book ??= fetcher('/openings.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => {
      book = null;
      return {};
    });
  return book;
}

export const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/**
 * The opening of a line is the deepest position on it that has a name. Positions are matched by EPD, so transpositions
 * (the same position reached by a different move order) are recognised.
 */
export function identify(data: Book, fens: string[]): Opening | null {
  for (let i = fens.length - 1; i >= 0; i--) {
    const hit = data[epd(fens[i])];
    if (hit) return { eco: hit[0], name: hit[1] };
  }
  return null;
}

/** Opening name for the line leading to the current position; updates as the user navigates. */
export function useOpening(fens: string[]): Opening | null {
  const [data, setData] = useState<Book | null>(null);
  useEffect(() => {
    let alive = true;
    void loadBook().then((b) => alive && setData(b));
    return () => {
      alive = false;
    };
  }, []);
  return data ? identify(data, fens) : null;
}
