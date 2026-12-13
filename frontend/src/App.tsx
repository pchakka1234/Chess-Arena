import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { SettingsMenu } from './components/SettingsMenu';
import { SettingsProvider } from './lib/settings';
import { GamePage } from './pages/GamePage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { JoinPage } from './pages/JoinPage';

export function App() {
  return (
    <SettingsProvider>
      <BrowserRouter>
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <header className="app-header">
          <Link to="/" className="brand" aria-label="Chess Arena home">
            <img src="/favicon.svg" alt="" width="28" height="28" />
            <span>Chess Arena</span>
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Play
            </NavLink>
            <NavLink to="/history">History</NavLink>
          </nav>
          <SettingsMenu />
        </header>
        <div id="content">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/game/:gameId" element={<GamePage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route
              path="*"
              element={
                <main className="page center-page">
                  <div className="empty-state">
                    <h1>Page not found</h1>
                    <Link className="btn btn-primary" to="/">
                      Back to home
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
