import { Icon } from './icons/Icon';

/** First / previous / next / last buttons for stepping through moves. */
export function ReviewControls({
  onFirst,
  onPrev,
  onNext,
  onLast,
  canBack,
  canForward,
}: {
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  canBack: boolean;
  canForward: boolean;
}) {
  return (
    <div className="review-controls" role="group" aria-label="Move navigation">
      <button className="icon-btn" onClick={onFirst} disabled={!canBack} aria-label="First move" title="Start position (Home)">
        <Icon name="first" />
      </button>
      <button className="icon-btn" onClick={onPrev} disabled={!canBack} aria-label="Previous move" title="Previous move (←)">
        <Icon name="prev" />
      </button>
      <button className="icon-btn" onClick={onNext} disabled={!canForward} aria-label="Next move" title="Next move (→)">
        <Icon name="next" />
      </button>
      <button className="icon-btn" onClick={onLast} disabled={!canForward} aria-label="Last move" title="End of line (End)">
        <Icon name="last" />
      </button>
    </div>
  );
}
