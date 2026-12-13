import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, api } from '../api/client';
import type { Color, GameMode, GameSummary } from '../api/types';
import { ColorPicker, TIME_CONTROLS, TimeControlPicker } from '../components/TimeControlPicker';
import { ENGINE_LEVELS } from '../engine/levels';
import { MODE_LABEL, formatDate } from '../lib/format';
import { useSettings } from '../lib/settings';
import { Icon } from '../components/icons/Icon';
import { MiniBoard } from '../components/MiniBoard';
import { ModeArt } from '../components/ModeArt';

const MODES: { mode: GameMode; title: string; description: string; cta: string }[] = [
  {
    mode: 'LOCAL',
    title: 'Pass and play',
    description: 'Two players, one device. Take turns on the same board, with optional clocks.',
    cta: 'Set up a game',
  },
  {
    mode: 'COMPUTER',
    title: 'Play the computer',
    description: 'Challenge Stockfish at eight strength levels, from first games to full engine strength.',
    cta: 'Choose a level',
  },
  {
    mode: 'ONLINE',
    title: 'Play a friend online',
    description: 'Create a private room and share the link. Moves sync instantly between browsers.',
    cta: 'Create a room',
  },
];

const SETUP_TITLE: Record<GameMode, string> = {
  LOCAL: 'New pass-and-play game',
  COMPUTER: 'New game against Stockfish',
  ONLINE: 'New online room',
};

const NAME_KEY = 'chess-arena.player-name';
const HERO_FEN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq - 0 4';

export function HomePage() {
  const navigate = useNavigate();
  const { settings } = useSettings();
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

  const choose = (m: GameMode) => {
    setMode(mode === m ? null : m);
    if (mode !== m) requestAnimationFrame(() => document.getElementById('setup-panel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  return (
    <main className="page home-page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Chess Arena</p>
          <h1>
            Every move <em>matters.</em>
          </h1>
          <p className="lede">
            Play a friend across the table, challenge Stockfish, or send a link to someone across the world. Every move
            is checked by the server and saved as you play, then reviewed with a full engine afterwards.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-large" onClick={() => choose('COMPUTER')}>
              Play now <Icon name="arrowRight" />
            </button>
            <Link className="btn btn-ghost btn-large" to="/analysis">
              <Icon name="chart" /> Open analysis board
            </Link>
          </div>
          <ul className="hero-points">
            <li>
              <Icon name="check" /> Server-validated rules
            </li>
            <li>
              <Icon name="check" /> Resume any game
            </li>
            <li>
              <Icon name="check" /> Stockfish 19 review
            </li>
          </ul>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-board">
            <MiniBoard fen={HERO_FEN} className="fluid" highlights={['c2', 'c3']} pieceStyle={settings.pieceStyle} />
          </div>
          <div className="hero-moves">
            <span className="hm-row">
              <span>1.</span>
              <span>e4</span>
              <span>e5</span>
            </span>
            <span className="hm-row">
              <span>2.</span>
              <span>Nf3</span>
              <span>Nc6</span>
            </span>
            <span className="hm-row">
              <span>3.</span>
              <span>Bc4</span>
              <span>Bc5</span>
            </span>
            <span className="hm-row now">
              <span>4.</span>
              <span>c3</span>
              <span />
            </span>
          </div>
          <div className="hero-eval">
            <span className="score">+0.31</span>
            <span className="muted">Italian Game · C53</span>
          </div>
        </div>
      </section>

      <section aria-labelledby="modes-heading">
        <div className="card-header">
          <h2 id="modes-heading" className="section-title">
            Choose how to play
          </h2>
        </div>
        <div className="mode-grid">
          {MODES.map((m) => (
            <button
              key={m.mode}
              data-mode={m.mode}
              className={`mode-card${mode === m.mode ? ' selected' : ''}`}
              onClick={() => choose(m.mode)}
              aria-expanded={mode === m.mode}
              aria-controls="setup-panel"
            >
              <span className="mode-art">
                <ModeArt mode={m.mode} />
              </span>
              <span className="mode-title">{m.title}</span>
              <span className="mode-description">{m.description}</span>
              <span className="mode-cta">
                {m.cta} <Icon name="arrowRight" size={16} />
              </span>
            </button>
          ))}
          <Link data-mode="ANALYSIS" className="mode-card" to="/analysis">
            <span className="mode-art">
              <ModeArt mode="ANALYSIS" />
            </span>
            <span className="mode-title">Analysis board</span>
            <span className="mode-description">
              Explore any position with Stockfish. Paste a FEN or PGN, branch into variations and export your work.
            </span>
            <span className="mode-cta">
              Start analysing <Icon name="arrowRight" size={16} />
            </span>
          </Link>
        </div>
        {mode && (
          <div id="setup-panel" className="setup-panel">
            <div className="setup-head">
              <h2>{SETUP_TITLE[mode]}</h2>
              <button className="icon-btn" aria-label="Close setup" onClick={() => setMode(null)}>
                <Icon name="close" />
              </button>
            </div>
            <GameSetup key={mode} mode={mode} onCreated={(id) => navigate(`/game/${id}`)} />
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
          {active?.length === 0 && (
            <p className="empty-inline">
              <Icon name="clock" /> No unfinished games. Pick a mode above to start one.
            </p>
          )}
          <ul className="continue-grid">
            {active?.slice(0, 6).map((g) => (
              <li key={g.id}>
                <Link to={`/game/${g.id}`} className="continue-card">
                  <MiniBoard
                    fen={g.fen}
                    size={64}
                    flipped={g.yourColors.length === 1 && g.yourColors[0] === 'BLACK'}
                    pieceStyle={settings.pieceStyle}
                  />
                  <span className="continue-info">
                    <span className="continue-players">
                      {g.whiteName} <span className="muted">vs</span> {g.blackName}
                    </span>
                    <span className="continue-meta">
                      {g.status === 'WAITING_FOR_OPPONENT' ? 'Waiting for opponent' : MODE_LABEL[g.mode]} ·{' '}
                      {g.timeControl ?? 'Untimed'}
                    </span>
                    <span className="continue-meta">
                      {movesLabel(g.ply)} · {formatDate(g.updatedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="join-heading" className="card join-card">
          <h2 id="join-heading" className="section-title">
            Join a room
          </h2>
          <p className="muted small">Got a code from a friend? Enter it here to take the empty seat.</p>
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
                <span className="level-meter" aria-hidden="true">
                  {ENGINE_LEVELS.map((x) => (
                    <i key={x.level} className={x.level <= l.level ? 'on' : undefined} />
                  ))}
                </span>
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
