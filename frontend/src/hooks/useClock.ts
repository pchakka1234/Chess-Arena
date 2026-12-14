import { useEffect, useRef, useState } from 'react';
import type { GameView } from '../api/types';

/**
 * Displays the server's clock, counting down the running side locally between updates. The server stays the
 * authority: when a displayed clock reaches zero we ask it to check for a flag fall instead of deciding ourselves.
 */
const FLAG_RETRY_MS = 3000;

export function useClock(game: GameView | null, receivedAt: number, onFlag: () => void) {
  const [now, setNow] = useState(() => Date.now());
  // When the flag was last reported for a ply. If the game is still active a few seconds later (a lost request or a
  // server error), it is reported again.
  const flagged = useRef<{ ply: number; at: number } | null>(null);
  const clock = game?.clock ?? null;
  const running = game?.status === 'ACTIVE' ? (clock?.running ?? null) : null;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [running]);

  const elapsed = running ? Math.max(0, now - receivedAt) : 0;
  const whiteMs = clock ? clock.whiteMs - (running === 'WHITE' ? elapsed : 0) : 0;
  const blackMs = clock ? clock.blackMs - (running === 'BLACK' ? elapsed : 0) : 0;
  const expired = running && (running === 'WHITE' ? whiteMs : blackMs) <= 0;

  useEffect(() => {
    if (!expired || !game) return;
    const last = flagged.current;
    if (last && last.ply === game.ply && now - last.at < FLAG_RETRY_MS) return;
    flagged.current = { ply: game.ply, at: now };
    onFlag();
  }, [expired, game, onFlag, now]);

  return { whiteMs: Math.max(0, whiteMs), blackMs: Math.max(0, blackMs), running };
}
