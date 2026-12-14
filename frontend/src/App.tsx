import { BrowserRouter, Link, NavLink, Route, Routes, useParams } from 'react-router';
import { Icon } from './components/icons/Icon';
import { SettingsMenu } from './components/SettingsMenu';
import { SettingsProvider } from './lib/settings';
import { AnalysisPage } from './pages/AnalysisPage';
import { GamePage } from './pages/GamePage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { JoinPage } from './pages/JoinPage';

/** A fresh GamePage per game id, so a rematch never shows a late response for the previous game or keeps its view state. */
function KeyedGamePage() {
  const { gameId } = useParams();
  return <GamePage key={gameId} />;
}

export function App() {
  return (
    <SettingsProvider>
      <BrowserRouter>
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <header className="app-header">
          <Link to="/" className="brand" aria-label="Chess Arena home">
            <img src="/favicon.svg" alt="" width="30" height="30" />
            <span className="brand-name">
              Chess <span className="brand-accent">Arena</span>
            </span>
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Play
            </NavLink>
            <NavLink to="/analysis">Analysis</NavLink>
            <NavLink to="/history">History</NavLink>
          </nav>
          <SettingsMenu />
        </header>
        <div id="content">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/game/:gameId" element={<KeyedGamePage />} />
            <Route path="/analysis" element={<AnalysisPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route
              path="*"
              element={
                <main className="page center-page">
                  <div className="empty-state">
                    <h1>Page not found</h1>
                    <Link className="btn btn-primary" to="/">
                      <Icon name="home" /> Back to home
                    </Link>
                  </div>
                </main>
              }
            />
          </Routes>
        </div>
      </BrowserRouter>
    </SettingsProvider>
  );
}
