import { useEffect, useRef } from 'react';
import type { Color } from '../api/types';
import type { PromotionPiece } from '../lib/chess';
import { piecesFor } from '../lib/pieces';
import { useSettings } from '../lib/settings';

const CHOICES: { piece: PromotionPiece; name: string }[] = [
  { piece: 'q', name: 'Queen' },
  { piece: 'r', name: 'Rook' },
  { piece: 'b', name: 'Bishop' },
  { piece: 'n', name: 'Knight' },
];

export function PromotionDialog({
  color,
  onChoose,
  onCancel,
}: {
  color: Color;
  onChoose: (piece: PromotionPiece) => void;
  onCancel: () => void;
}) {
  const { settings } = useSettings();
  const pieces = piecesFor(settings.pieceStyle);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const prefix = color === 'WHITE' ? 'w' : 'b';
  return (
    <div className="promotion-overlay" role="dialog" aria-modal="true" aria-label="Choose a promotion piece" onClick={onCancel}>
      <div className="promotion-card" onClick={(e) => e.stopPropagation()}>
        <p className="promotion-title">Promote to</p>
        <div className="promotion-choices">
          {CHOICES.map(({ piece, name }, i) => {
            const render = pieces[prefix + piece.toUpperCase()];
            return (
              <button
                key={piece}
                ref={i === 0 ? first : undefined}
                className="promotion-choice"
                onClick={() => onChoose(piece)}
                aria-label={name}
                title={name}
              >
                {render?.({ svgStyle: { width: '100%', height: '100%' } })}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
