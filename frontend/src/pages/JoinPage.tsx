import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api/client';
import type { GameView } from '../api/types';

export function JoinPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [room, setRoom] = useState<GameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(localStorage.getItem('chess-arena.player-name') ?? '');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    api
      .getRoom(code)
      .then((game) => {
        // Already seated in this room (e.g. the creator opening their own link): go straight to the board.
        if (game.yourColors.length > 0) navigate(`/game/${game.id}`, { replace: true });
        else setRoom(game);
      })
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? 'There is no room with that code.' : e.message));
  }, [code, navigate]);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setJoining(true);
    try {
      if (name.trim()) localStorage.setItem('chess-arena.player-name', name.trim());
      const game = await api.joinRoom(code, name);
      navigate(`/game/${game.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not join the room.');
      setJoining(false);
    }
  };

  const host = room ? (room.white.joined ? room.white.name : room.black.name) : '';
  const yourColor = room ? (room.white.joined ? 'Black' : 'White') : '';

  return (
    <main className="page center-page">
      <div className="card join-card">
        <p className="eyebrow">Private room {code.toUpperCase()}</p>
        {error && (
          <>
            <h1>Can’t join this room</h1>
            <p className="form-error" role="alert">
              {error}
            </p>
            <Link className="btn btn-primary" to="/">
              Back to home
            </Link>
          </>
        )}
        {!error && !room && <div className="spinner" aria-label="Loading room" />}
        {!error && room && room.status !== 'WAITING_FOR_OPPONENT' && (
          <>
            <h1>This room is full</h1>
            <p className="muted">Both seats are taken. You can still watch the game.</p>
            <Link className="btn btn-primary" to={`/game/${room.id}`}>
              Watch the game
            </Link>
          </>
        )}
        {!error && room && room.status === 'WAITING_FOR_OPPONENT' && (
          <form onSubmit={join} className="setup-form">
            <h1>{host} invited you to play</h1>
            <p className="muted">
              You’ll play as {yourColor}
              {room.clock ? ` with a ${room.clock.initialMs / 60000}+${room.clock.incrementMs / 1000} clock` : ', untimed'}.
            </p>
            <label className="field">
              <span>Your name</span>
              <input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </label>
            <button className="btn btn-primary btn-large" disabled={joining}>
              {joining ? 'Joining…' : 'Join game'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
