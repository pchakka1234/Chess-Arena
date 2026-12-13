export function ReviewControls({
  shownPly,
  lastPly,
  onSelect,
}: {
  shownPly: number;
  lastPly: number;
  onSelect: (ply: number) => void;
}) {
  return (
    <div className="review-controls" role="group" aria-label="Move navigation">
      <button className="icon-btn" onClick={() => onSelect(0)} disabled={shownPly === 0} aria-label="First move" title="First move (Home)">
        ⏮
      </button>
      <button className="icon-btn" onClick={() => onSelect(shownPly - 1)} disabled={shownPly === 0} aria-label="Previous move" title="Previous move (←)">
        ◀
      </button>
      <button className="icon-btn" onClick={() => onSelect(shownPly + 1)} disabled={shownPly >= lastPly} aria-label="Next move" title="Next move (→)">
        ▶
      </button>
      <button className="icon-btn" onClick={() => onSelect(lastPly)} disabled={shownPly >= lastPly} aria-label="Last move" title="Latest position (End)">
        ⏭
      </button>
    </div>
  );
}
