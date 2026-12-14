import type { Color, PlayerView } from '../api/types';
import { formatClock } from '../lib/format';
import { PieceIcon } from '../lib/pieces';
import { useSettings } from '../lib/settings';
import { Icon } from './icons/Icon';

/** Player card: avatar, name, connection state, captured pieces, material balance and clock. */
export function PlayerBar({
  player,
  color,
  captured,
  advantage,
  clockMs,
  clockRunning,
  toMove,
  online,
  thinking = false,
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
  thinking?: boolean;
}) {
  const { settings } = useSettings();
  const low = clockMs !== null && clockMs < 20_000;
  return (
    <div className={`player-bar${toMove ? ' to-move' : ''}`} data-testid={`player-${color.toLowerCase()}`}>
      <div className={`avatar avatar-${player.computer ? 'computer' : color.toLowerCase()}`} aria-hidden="true">
        {player.computer ? <Icon name="cpu" size={22} /> : <PieceIcon piece={color === 'WHITE' ? 'K' : 'k'} size={28} style={settings.pieceStyle} />}
      </div>
      <div className="player-info">
        <div className="player-name">
          <span>{player.name}</span>
          {online !== undefined && !player.joined && <span className="presence presence-off">Not joined yet</span>}
          {online !== undefined && player.joined && (
            <span className={`presence ${online ? 'presence-on' : 'presence-off'}`} title={online ? 'Connected' : 'Disconnected'}>
              <span className="dot" />
              <span className="hide-sm">{online ? 'Online' : 'Offline'}</span>
              <span className="sr-only">{online ? 'connected' : 'disconnected'}</span>
            </span>
          )}
          {thinking && (
            <span className="thinking" role="status">
              <span className="dot pulse" /> Thinking
            </span>
          )}
        </div>
        <div className="captured" aria-label={`${captured.length} pieces captured`}>
          <span className="captured-pieces">
            {captured.map((p, i) => (
              <PieceIcon
                key={i}
                piece={p}
                size={18}
                style={settings.pieceStyle}
                className={i > 0 && captured[i - 1] !== p ? 'new-kind' : undefined}
              />
            ))}
          </span>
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
