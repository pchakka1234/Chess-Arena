import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client';
import type { GameMode, GameSummary, Stats } from '../api/types';
import { MODE_LABEL, formatDate, resultScore, terminationText } from '../lib/format';

type Filter = 'ALL' | GameMode;

export function HistoryPage() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');

  useEffect(() => {
    Promise.all([api.listGames(200), api.stats()])
      .then(([g, s]) => {
        setGames(g);
        setStats(s);
      })
      .catch((e) => setError(e.message));
  }, []);

  const shown = games?.filter((g) => filter === 'ALL' || g.mode === filter) ?? [];

  return (
    <main className="page history-page">
      <h1>Your games</h1>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {stats && (
        <section className="stats-grid" aria-label="Statistics">
          <Stat label="Games played" value={stats.totalGames} detail={`${stats.activeGames} in progress`} />
          <Stat
            label="vs Computer"
            value={`${stats.vsComputer.wins}–${stats.vsComputer.losses}–${stats.vsComputer.draws}`}
            detail="wins · losses · draws"
          />
          <Stat
            label="Online"
            value={`${stats.online.wins}–${stats.online.losses}–${stats.online.draws}`}
            detail="wins · losses · draws"
          />
          <Stat
            label="Pass and play"
            value={`${stats.local.whiteWins}–${stats.local.blackWins}–${stats.local.draws}`}
            detail="White wins · Black wins · draws"
          />
        </section>
      )}

      <div className="filter-row" role="group" aria-label="Filter games">
        {(['ALL', 'LOCAL', 'COMPUTER', 'ONLINE'] as Filter[]).map((f) => (
          <button key={f} className={`filter-btn${filter === f ? ' selected' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'ALL' ? 'All' : MODE_LABEL[f]}
          </button>
        ))}
      </div>

      {games === null && !error && <div className="spinner" aria-label="Loading games" />}
      {games !== null && shown.length === 0 && (
        <div className="empty-state">
          <p>No games here yet.</p>
          <Link className="btn btn-primary" to="/">
            Start a game
          </Link>
        </div>
      )}
      {shown.length > 0 && (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th scope="col">Players</th>
                <th scope="col">Result</th>
                <th scope="col" className="hide-sm">Mode</th>
                <th scope="col" className="hide-sm">Moves</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((g) => (
                <tr key={g.id}>
                  <td>
                    <Link to={`/game/${g.id}`} className="link">
                      {g.whiteName} vs {g.blackName}
                    </Link>
                  </td>
                  <td>
                    {g.status === 'FINISHED' ? (
                      <span title={g.termination ? terminationText(g.termination) : undefined}>
                        <strong>{resultScore(g.result)}</strong>{' '}
                        <span className="muted hide-sm">{g.termination ? terminationText(g.termination) : ''}</span>
                      </span>
                    ) : (
                      <span className="badge">{g.status === 'ACTIVE' ? 'In progress' : 'Waiting'}</span>
                    )}
                  </td>
                  <td className="hide-sm">
                    {MODE_LABEL[g.mode]}
                    {g.timeControl ? ` · ${g.timeControl}` : ''}
                  </td>
                  <td className="hide-sm">{Math.ceil(g.ply / 2)}</td>
                  <td>{formatDate(g.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="stat">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      <p className="stat-detail">{detail}</p>
    </div>
  );
}
