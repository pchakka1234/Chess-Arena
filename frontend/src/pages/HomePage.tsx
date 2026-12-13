import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, api } from '../api/client';
import type { Color, GameMode, GameSummary } from '../api/types';
import { ColorPicker, TIME_CONTROLS, TimeControlPicker } from '../components/TimeControlPicker';
import { ENGINE_LEVELS } from '../engine/levels';
import { MODE_LABEL, formatDate } from '../lib/format';

const MODES: { mode: GameMode; title: string; description: string; icon: string }[] = [
  {
    mode: 'LOCAL',
    title: 'Pass and play',
    description: 'Two players, one device. Take turns on the same board, with optional clocks.',
    icon: '♞',
  },
  {
    mode: 'COMPUTER',
    title: 'Play the computer',
    description: 'Challenge Stockfish at eight strength levels, from first games to full engine strength.',
    icon: '♜',
  },
  {
    mode: 'ONLINE',
    title: 'Play a friend online',
    description: 'Create a private room and share the link. Moves sync instantly between browsers.',
    icon: '♛',
  },
];

const NAME_KEY = 'chess-arena.player-name';

export function HomePage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<GameMode | null>(null);
  const [active, setActive] = useState<GameSummary[] | null>(null);
  const [joinCode, setJoinCode] = useState('');

  useEffect(() => {
    api
      .listGames(20)
      .then((games) => setActive(games.filter((g) => g.status !== 'FINISHED')))
      .catch(() => setActive([]));
  }, []);

  const join = (e: FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code) navigate(`/join/${encodeURIComponent(code)}`);
  };

  return (
    <main className="page home-page">
      <section className="hero">
        <h1>Play chess your way.</h1>
        <p className="lede">
          Every move is checked by the server and saved as you play, so you can refresh, close the tab, or come back
          tomorrow and pick up exactly where you left off.
        </p>
      </section>

      <section aria-labelledby="modes-heading">
        <h2 id="modes-heading" className="section-title">
          Start a game
        </h2>
        <div className="mode-grid">
          {MODES.map((m) => (
            <button
              key={m.mode}
              className={`mode-card${mode === m.mode ? ' selected' : ''}`}
              onClick={() => setMode(mode === m.mode ? null : m.mode)}
              aria-expanded={mode === m.mode}
              aria-controls="setup-panel"
            >
              <span className="mode-icon" aria-hidden="true">
                {m.icon}
              </span>
              <span className="mode-title">{m.title}</span>
              <span className="mode-description">{m.description}</span>
            </button>
          ))}
        </div>
        {mode && (
          <div id="setup-panel" className="setup-panel">
            <GameSetup mode={mode} onCreated={(id) => navigate(`/game/${id}`)} />
          </div>
        )}
      </section>

      <div className="home-columns">
        <section aria-labelledby="resume-heading" className="card">
          <div className="card-header">
            <h2 id="resume-heading" className="section-title">
              Continue playing
            </h2>
            <Link to="/history" className="link">
              All games
            </Link>
          </div>
          {active === null && <div className="spinner small" aria-label="Loading games" />}
          {active?.length === 0 && <p className="muted">No unfinished games. Start one above.</p>}
          <ul className="game-rows">
            {active?.slice(0, 5).map((g) => (
              <li key={g.id}>
                <Link to={`/game/${g.id}`} className="game-row">
                  <span className="game-row-players">
                    {g.whiteName} <span className="muted">vs</span> {g.blackName}
                  </span>
                  <span className="game-row-meta">
                    {g.status === 'WAITING_FOR_OPPONENT' ? 'Waiting for opponent' : MODE_LABEL[g.mode]} · {movesLabel(g.ply)} ·{' '}
                    {formatDate(g.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="join-heading" className="card">
          <h2 id="join-heading" className="section-title">
            Join a room
          </h2>
          <p className="muted">Got a code from a friend? Enter it here.</p>
          <form className="join-form" onSubmit={join}>
            <input
              className="input mono"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 12))}
              placeholder="ROOM CODE"
              aria-label="Room code"
              autoCapitalize="characters"
            />
            <button className="btn btn-primary" disabled={!joinCode.trim()}>
              Join
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

function movesLabel(ply: number) {
  const moves = Math.ceil(ply / 2);
  return moves === 1 ? '1 move' : `${moves} moves`;
}

function GameSetup({ mode, onCreated }: { mode: GameMode; onCreated: (id: string) => void }) {
  const savedName = localStorage.getItem(NAME_KEY) ?? '';
  const [whiteName, setWhiteName] = useState('');
  const [blackName, setBlackName] = useState('');
  const [playerName, setPlayerName] = useState(savedName);
  const [color, setColor] = useState<Color | 'RANDOM'>('WHITE');
  const [level, setLevel] = useState(3);
  const [timeControl, setTimeControl] = useState('untimed');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    if (playerName.trim()) localStorage.setItem(NAME_KEY, playerName.trim());
    try {
      const tc = TIME_CONTROLS.find((t) => t.id === timeControl)?.value ?? null;
      const game = await api.createGame(
        mode === 'LOCAL'
          ? { mode, whiteName, blackName, timeControl: tc }
          : mode === 'COMPUTER'
            ? { mode, playerName, color, computerLevel: level, timeControl: tc }
            : { mode, playerName, color, timeControl: tc },
      );
      onCreated(game.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the game.');
      setSubmitting(false);
    }
  };

  return (
    <form className="setup-form" onSubmit={submit} aria-label={`${MODE_LABEL[mode]} setup`}>
      {mode === 'LOCAL' ? (
        <div className="field-row">
          <label className="field">
            <span>White</span>
            <input className="input" value={whiteName} maxLength={24} placeholder="White" onChange={(e) => setWhiteName(e.target.value)} />
          </label>
          <label className="field">
            <span>Black</span>
            <input className="input" value={blackName} maxLength={24} placeholder="Black" onChange={(e) => setBlackName(e.target.value)} />
          </label>
        </div>
      ) : (
        <label className="field">
          <span>Your name</span>
          <input className="input" value={playerName} maxLength={24} placeholder="Your name" onChange={(e) => setPlayerName(e.target.value)} />
        </label>
      )}

      {mode !== 'LOCAL' && (
        <ColorPicker
          value={color}
          onChange={setColor}
          options={[
            { value: 'WHITE', label: 'White' },
            { value: 'RANDOM', label: 'Random' },
            { value: 'BLACK', label: 'Black' },
          ]}
        />
      )}

      {mode === 'COMPUTER' && (
        <fieldset className="field">
          <legend>Strength</legend>
          <div className="level-grid">
            {ENGINE_LEVELS.map((l) => (
              <label key={l.level} className={`chip level-chip${level === l.level ? ' selected' : ''}`}>
                <input type="radio" name="level" value={l.level} checked={level === l.level} onChange={() => setLevel(l.level)} />
                <span className="chip-label">
                  {l.level} · {l.label}
                </span>
                <span className="chip-detail">{l.description}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <TimeControlPicker value={timeControl} onChange={setTimeControl} />

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="setup-actions">
        <button className="btn btn-primary btn-large" disabled={submitting}>
          {submitting ? 'Starting…' : mode === 'ONLINE' ? 'Create room' : 'Start game'}
        </button>
      </div>
    </form>
  );
}
