import { useEffect, useRef } from 'react';
import type { MoveView } from '../api/types';

interface MoveListProps {
  moves: MoveView[];
  /** Ply currently shown on the board (0 = start position). */
  shownPly: number;
  pendingSan: string | null;
  initialFen: string;
  onSelect: (ply: number) => void;
}

export function MoveList({ moves, shownPly, pendingSan, initialFen, onSelect }: MoveListProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [shownPly, moves.length]);

  const blackFirst = initialFen.split(' ')[1] === 'b';
  const firstMoveNumber = Number(initialFen.split(' ')[5] ?? 1);
  const entries = moves.map((m) => ({ ply: m.ply, san: m.san, pending: false }));
  if (pendingSan) entries.push({ ply: moves.length + 1, san: pendingSan, pending: true });

  const rows: { number: number; white?: (typeof entries)[number]; black?: (typeof entries)[number] }[] = [];
  entries.forEach((entry, index) => {
    const offset = index + (blackFirst ? 1 : 0);
    const rowIndex = Math.floor(offset / 2);
    rows[rowIndex] ??= { number: firstMoveNumber + rowIndex };
    if (offset % 2 === 0) rows[rowIndex].white = entry;
    else rows[rowIndex].black = entry;
  });

  if (entries.length === 0) {
    return <p className="empty-moves">No moves yet. White to play.</p>;
  }

  const cell = (entry?: (typeof entries)[number]) =>
    entry ? (
      <button
        ref={entry.ply === shownPly ? activeRef : undefined}
        className={`move-cell${entry.ply === shownPly ? ' active' : ''}${entry.pending ? ' pending' : ''}`}
        onClick={() => !entry.pending && onSelect(entry.ply)}
        aria-current={entry.ply === shownPly ? 'step' : undefined}
        disabled={entry.pending}
      >
        {entry.san}
      </button>
    ) : (
      <span className="move-cell empty">{blackFirst && rows[0]?.white === undefined ? '…' : ''}</span>
    );

  return (
    <ol className="move-list" aria-label="Moves">
      {rows.map((row) => (
        <li key={row.number} className="move-row">
          <span className="move-number">{row.number}.</span>
          {cell(row.white)}
          {cell(row.black)}
        </li>
      ))}
    </ol>
  );
}
