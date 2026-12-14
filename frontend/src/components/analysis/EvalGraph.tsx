import type { MoveReview, PositionEval } from '../../analysis/review';

interface EvalGraphProps {
  /** Evaluation of each main-line position, index 0 = start. Missing entries are still being computed. */
  evals: (PositionEval | undefined)[];
  reviews: (MoveReview | null)[];
  /** Index of the main-line position shown on the board, or null when in a variation off the main line. */
  current: number | null;
  onSelect: (index: number) => void;
  done: number;
  total: number;
  failed: boolean;
}

const DOT: Record<string, string> = { inaccuracy: '#d6a53a', mistake: '#e07b39', blunder: '#d9483b' };
const W = 600;
const H = 110;

/**
 * The whole game's evaluation as White's winning chances: the white area is White's share. Mate scores sit at the
 * edges. Clicking jumps to that move; mistakes and blunders are marked with dots.
 */
export function EvalGraph({ evals, reviews, current, onSelect, done, total, failed }: EvalGraphProps) {
  const n = Math.max(1, evals.length - 1);
  const x = (i: number) => (i / n) * W;
  const y = (white: number) => H - (white / 100) * H;
  // Carry the last known value forward so the shape stays continuous while the review is in progress.
  const values: number[] = [];
  for (const e of evals) values.push(e ? e.white : (values[values.length - 1] ?? 50));
  const known = evals.findLastIndex((e) => !!e);
  const upto = Math.max(0, known);
  const path = values
    .slice(0, upto + 1)
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(' ');
  const area = `${path} L${x(upto).toFixed(1)},${H} L0,${H} Z`;

  const pick = (clientX: number, rect: DOMRect) => {
    const i = Math.round(((clientX - rect.left) / rect.width) * n);
    onSelect(Math.max(0, Math.min(evals.length - 1, i)));
  };

  return (
    <div className="eval-graph">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Evaluation graph. Click to jump to a move."
        onClick={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
      >
        {known >= 0 && <path className="area-white" d={area} />}
        <line className="midline" x1="0" x2={W} y1={H / 2} y2={H / 2} />
        {current !== null && <line className="cursor" x1={x(current)} x2={x(current)} y1="0" y2={H} vectorEffect="non-scaling-stroke" />}
        {reviews.map((r, i) =>
          r && (r.quality === 'mistake' || r.quality === 'blunder' || r.quality === 'inaccuracy') ? (
            <circle
              key={i}
              cx={x(i + 1)}
              cy={y(values[i + 1])}
              r={r.quality === 'inaccuracy' ? 3 : 4.5}
              fill={DOT[r.quality]}
              stroke="#111"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ) : null,
        )}
      </svg>
      {!failed && done < total && (
        <div className="eval-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Reviewing the game">
          <i style={{ width: `${(done / total) * 100}%` }} />
        </div>
      )}
      {failed && <p className="muted small">The game review stopped because Stockfish did not respond. Reopen the game to try again.</p>}
    </div>
  );
}
