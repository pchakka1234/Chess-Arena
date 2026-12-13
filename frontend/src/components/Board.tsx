import { useMemo, useState, type CSSProperties } from 'react';
import { Chessboard, type PieceDropHandlerArgs, type SquareHandlerArgs, type PieceHandlerArgs } from 'react-chessboard';
import type { Color } from '../api/types';
import { kingSquare, legalTargets, needsPromotion, pieceColorAt, type PromotionPiece } from '../lib/chess';
import { piecesFor } from '../lib/pieces';
import { BOARD_THEMES, useSettings } from '../lib/settings';
import { PromotionDialog } from './PromotionDialog';

interface BoardProps {
  fen: string;
  orientation: Color;
  /** Colours the user may move right now; empty when the board is read-only. */
  movableColors: Color[];
  lastMove: { from: string; to: string } | null;
  checkColor: Color | null;
  onMove: (uci: string) => void;
  arrows?: BoardArrow[];
  /** Position-editor mode: clicks go here and pieces cannot be moved. */
  onEditSquare?: (square: string) => void;
}

export interface BoardArrow {
  from: string;
  to: string;
  /** Defaults to the theme's arrow colour. */
  color?: string;
}

/**
 * The interactive board. Supports drag-and-drop and click-to-move, highlights the selected piece, its legal moves,
 * the previous move and a king in check, and asks which piece to promote to.
 */
export function Board({ fen, orientation, movableColors, lastMove, checkColor, onMove, arrows = [], onEditSquare }: BoardProps) {
  const { settings } = useSettings();
  const palette = BOARD_THEMES[settings.boardTheme];
  // Selection and pending promotion belong to the position they were made in: a new position (our move confirmed,
  // or the opponent moved) makes them stale, so they are stored with their FEN and ignored once it changes.
  const [selection, setSelection] = useState<{ fen: string; square: string } | null>(null);
  const [promotionState, setPromotionState] = useState<{ fen: string; from: string; to: string } | null>(null);
  const selected = selection?.fen === fen ? selection.square : null;
  const promotion = promotionState?.fen === fen ? promotionState : null;
  const setSelected = (square: string | null) => setSelection(square ? { fen, square } : null);
  const setPromotion = (move: { from: string; to: string } | null) => setPromotionState(move ? { fen, ...move } : null);

  const sideToMove: Color = fen.split(' ')[1] === 'w' ? 'WHITE' : 'BLACK';
  const canMove = movableColors.includes(sideToMove);
  const targets = useMemo(() => (selected ? legalTargets(fen, selected) : []), [fen, selected]);

  const ownsPiece = (square: string) => canMove && pieceColorAt(fen, square) === sideToMove;

  const attempt = (from: string, to: string): boolean => {
    if (!legalTargets(fen, from).some((t) => t.to === to)) return false;
    if (needsPromotion(fen, from, to)) {
      setPromotion({ from, to });
      setSelected(null);
      return false;
    }
    setSelected(null);
    onMove(from + to);
    return true;
  };

  const handleSquareClick = ({ square }: SquareHandlerArgs) => {
    if (onEditSquare) {
      onEditSquare(square);
      return;
    }
    if (!canMove) return;
    if (selected && selected !== square && attempt(selected, square)) return;
    setSelected(ownsPiece(square) && selected !== square ? square : null);
  };

  const handleDrop = ({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean => {
    if (!targetSquare || !canMove || sourceSquare === targetSquare) return false;
    return attempt(sourceSquare, targetSquare);
  };

  const squareStyles: Record<string, CSSProperties> = {};
  if (lastMove) {
    squareStyles[lastMove.from] = { background: 'var(--last-move)' };
    squareStyles[lastMove.to] = { background: 'var(--last-move)' };
  }
  if (checkColor) {
    const king = kingSquare(fen, checkColor);
    if (king) squareStyles[king] = { background: 'radial-gradient(circle, var(--check) 0%, var(--check) 35%, transparent 75%)' };
  }
  if (selected) {
    squareStyles[selected] = { ...squareStyles[selected], boxShadow: 'inset 0 0 0 4px var(--select)' };
    if (settings.showLegalMoves) {
      for (const t of targets) {
        squareStyles[t.to] = {
          ...squareStyles[t.to],
          backgroundImage: t.capture
            ? 'radial-gradient(circle, transparent 58%, var(--target) 60%)'
            : 'radial-gradient(circle, var(--target) 22%, transparent 24%)',
        };
      }
    }
  }

  return (
    <div className="board-frame" data-testid="board" data-fen={fen}>
      <Chessboard
        options={{
          id: 'arena-board',
          position: fen,
          boardOrientation: orientation === 'WHITE' ? 'white' : 'black',
          allowDragging: canMove && !promotion && !onEditSquare,
          canDragPiece: ({ square }: PieceHandlerArgs) => (square ? ownsPiece(square) : false),
          onPieceDrag: ({ square }: PieceHandlerArgs) => setSelected(square),
          onPieceDrop: handleDrop,
          onSquareClick: handleSquareClick,
          squareStyles,
          lightSquareStyle: { backgroundColor: palette.light },
          darkSquareStyle: { backgroundColor: palette.dark },
          pieces: piecesFor(settings.pieceStyle),
          showNotation: settings.showCoordinates,
          lightSquareNotationStyle: { color: palette.dark, fontWeight: 700, fontFamily: 'var(--font-body)' },
          darkSquareNotationStyle: { color: palette.light, fontWeight: 700, fontFamily: 'var(--font-body)' },
          dropSquareStyle: { boxShadow: 'inset 0 0 0 4px var(--select)' },
          animationDurationInMs: 160,
          arrows: arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: a.color ?? 'rgba(52, 181, 133, 0.85)' })),
          allowDrawingArrows: true,
          boardStyle: { borderRadius: '10px', overflow: 'hidden' },
        }}
      />
      {promotion && (
        <PromotionDialog
          color={sideToMove}
          onChoose={(piece: PromotionPiece) => {
            const { from, to } = promotion;
            setPromotion(null);
            onMove(from + to + piece);
          }}
          onCancel={() => setPromotion(null)}
        />
      )}
    </div>
  );
}
