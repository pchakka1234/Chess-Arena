import type { Color, PlayerView } from '../api/types';
import { formatClock } from '../lib/format';

const GLYPHS: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

export function PlayerBar({
  player,
  color,
  captured,
  advantage,
  clockMs,
  clockRunning,
  toMove,
  online,
}: {
  player: PlayerView;
  color: Color;
  /** Pieces this player has captured, as FEN letters. */
  captured: string[];
  advantage: number;
  clockMs: number | null;
  clockRunning: boolean;
  toMove: boolean;
  /** For online games: whether this player is currently connected. */
  online?: boolean;
}) {
  const low = clockMs !== null && clockMs < 20_000;
  return (
    <div className={`player-bar${toMove ? ' to-move' : ''}`} data-testid={`player-${color.toLowerCase()}`}>
      <div className={`avatar avatar-${color.toLowerCase()}`} aria-hidden="true">
        {player.computer ? '⚙' : player.name.slice(0, 1).toUpperCase()}
      </div>
      <div className="player-info">
        <div className="player-name">
          <span>{player.name}</span>
          {online !== undefined && (
            <span className={`presence ${online ? 'presence-on' : 'presence-off'}`} title={online ? 'Connected' : 'Disconnected'}>
              <span className="sr-only">{online ? 'connected' : 'disconnected'}</span>
            </span>
          )}
        </div>
        <div className="captured" aria-label={`${captured.length} pieces captured`}>
          <span className="captured-pieces">{captured.map((p) => GLYPHS[p.toLowerCase()]).join('')}</span>
          {advantage > 0 && <span className="advantage">+{advantage}</span>}
        </div>
      </div>
      {clockMs !== null && (
        <div
          className={`clock${clockRunning ? ' running' : ''}${low ? ' low' : ''}`}
          role="timer"
          aria-label={`${color === 'WHITE' ? 'White' : 'Black'} clock`}
        >
          {formatClock(clockMs)}
        </div>
      )}
    </div>
  );
}
