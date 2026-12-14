import type { PositionEval } from '../analysis/review';
import type { EngineLine } from '../engine/stockfish';

/** Evaluation from White's point of view as a bar; mate scores fill the bar completely. */
/** `terminal` is the result of a finished position (checkmate or a draw), where the engine has no line to report. */
export function EvalBar({ line, flipped, terminal = null }: { line: EngineLine | null; flipped: boolean; terminal?: PositionEval | null }) {
  let whiteShare = 50;
  let label = '0.0';
  if (terminal) {
    whiteShare = terminal.white;
    label = terminal.mate === 0 ? '#' : '½';
  } else if (line?.mate != null) {
    whiteShare = line.mate > 0 ? 100 : 0;
    label = `${line.mate > 0 ? '' : '-'}M${Math.abs(line.mate)}`;
  } else if (line?.cp != null) {
    // Logistic mapping so small advantages are visible and large ones saturate.
    whiteShare = 100 / (1 + Math.exp(-line.cp / 250));
    label = (line.cp > 0 ? '+' : '') + (line.cp / 100).toFixed(1);
  }
  return (
    <div className={`eval-bar${flipped ? ' flipped' : ''}`} role="img" aria-label={`Evaluation ${label}`}>
      <div className="eval-white" style={{ height: `${whiteShare}%` }} />
      <span className={`eval-label ${whiteShare >= 50 ? 'eval-label-white' : 'eval-label-black'}`}>{label}</span>
    </div>
  );
}
