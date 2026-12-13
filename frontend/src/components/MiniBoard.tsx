import { memo } from 'react';
import { PieceIcon, type PieceStyle } from '../lib/pieces';

/**
 * A small, static board drawn from a FEN, for previews and illustrations. It renders 64 plain squares instead of a
 * full interactive board, so a list of previews stays cheap.
 */
export const MiniBoard = memo(function MiniBoard({
  fen,
  size = 96,
  flipped = false,
  highlights = [],
  light = 'var(--board-light)',
  dark = 'var(--board-dark)',
  pieceStyle = 'classic',
  label,
  className,
}: {
  fen: string;
  size?: number;
  flipped?: boolean;
  highlights?: string[];
  light?: string;
  dark?: string;
  pieceStyle?: PieceStyle;
  label?: string;
  className?: string;
}) {
  const rows = fen.split(' ')[0].split('/');
  const squares: { name: string; piece: string | null; dark: boolean }[] = [];
  rows.forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) {
          squares.push({ name: 'abcdefgh'[file] + (8 - r), piece: null, dark: (r + file) % 2 === 1 });
          file++;
        }
      } else {
        squares.push({ name: 'abcdefgh'[file] + (8 - r), piece: ch, dark: (r + file) % 2 === 1 });
        file++;
      }
    }
  });
  if (flipped) squares.reverse();
  const cell = size / 8;
  return (
    <div
      className={className ? `mini-board ${className}` : 'mini-board'}
      style={{ width: size, height: size, gridTemplateColumns: `repeat(8, ${cell}px)` }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {squares.map((sq) => (
        <span
          key={sq.name}
          className={highlights.includes(sq.name) ? 'mini-square hl' : 'mini-square'}
          style={{ width: cell, height: cell, background: sq.dark ? dark : light }}
        >
          {sq.piece && <PieceIcon piece={sq.piece} size={cell} style={pieceStyle} />}
        </span>
      ))}
    </div>
  );
});
