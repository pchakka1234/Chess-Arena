import type { MoveQuality, MoveReview } from '../../analysis/review';
import { QUALITY_LABEL, QUALITY_SYMBOL } from '../../analysis/review';

const SHOWN: MoveQuality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

/** Counts of each move classification for both players, plus a jump to the next mistake. */
export function ReviewSummary({
  reviews,
  whiteName,
  blackName,
  onNextMistake,
  hasNext,
}: {
  reviews: (MoveReview | null)[];
  whiteName: string;
  blackName: string;
  onNextMistake: () => void;
  hasNext: boolean;
}) {
  const count = (color: 'w' | 'b', q: MoveQuality) => reviews.filter((r) => r?.color === color && r.quality === q).length;
  return (
    <div className="analysis-panel">
      <div className="quality-summary">
        <span className="qs-head">Move quality</span>
        <span className="qs-head" title={whiteName}>
          White
        </span>
        <span className="qs-head" title={blackName}>
          Black
        </span>
        {SHOWN.map((q) => (
          <span key={q} style={{ display: 'contents' }}>
            <span className="label">
              <span className={`q q-${q}`}>{QUALITY_SYMBOL[q]}</span>
              {QUALITY_LABEL[q]}
            </span>
            <span className="num">{count('w', q)}</span>
            <span className="num">{count('b', q)}</span>
          </span>
        ))}
      </div>
      <button className="btn btn-ghost btn-small" onClick={onNextMistake} disabled={!hasNext}>
        Next mistake
      </button>
    </div>
  );
}
