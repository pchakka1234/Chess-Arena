import type { CSSProperties } from 'react';
import { defaultPieces, type PieceRenderObject } from 'react-chessboard';

/**
 * Piece styles. All of them use the piece drawings that ship with react-chessboard (the classic Colin M.L. Burnett
 * shapes, see README licences); a style only changes the fill colours, so every set stays crisp at any size.
 */
export type PieceStyle = 'classic' | 'ivory' | 'contrast';

export const PIECE_STYLES: Record<PieceStyle, { label: string; white: string; black: string }> = {
  classic: { label: 'Classic', white: '#ffffff', black: '#000000' },
  ivory: { label: 'Ivory & Onyx', white: '#f6eedb', black: '#1f2a25' },
  contrast: { label: 'High contrast', white: '#ffffff', black: '#0b0b0b' },
};

const cache = new Map<PieceStyle, PieceRenderObject>();

export function piecesFor(style: PieceStyle): PieceRenderObject {
  const cached = cache.get(style);
  if (cached) return cached;
  const { white, black } = PIECE_STYLES[style];
  const result: PieceRenderObject = {};
  for (const [key, render] of Object.entries(defaultPieces)) {
    const fill = key.startsWith('w') ? white : black;
    result[key] = (props) =>
      render({
        ...props,
        fill,
        svgStyle: {
          ...props?.svgStyle,
          filter: style === 'contrast' ? 'drop-shadow(0 1px 1px rgba(0,0,0,0.45))' : undefined,
        },
      });
  }
  cache.set(style, result);
  return result;
}

/** A single piece drawn outside the board (captured pieces, previews, illustrations). `piece` is a FEN letter. */
export function PieceIcon({ piece, style = 'classic', size = 20, className }: { piece: string; style?: PieceStyle; size?: number; className?: string }) {
  const key = (piece === piece.toUpperCase() ? 'w' : 'b') + piece.toUpperCase();
  const render = piecesFor(style)[key];
  const box: CSSProperties = { width: size, height: size, display: 'inline-block', flex: 'none' };
  return (
    <span className={className} style={box} aria-hidden="true">
      {render?.()}
    </span>
  );
}
