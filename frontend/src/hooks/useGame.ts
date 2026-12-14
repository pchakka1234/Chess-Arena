import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { GameView } from '../api/types';
import { tryMove } from '../lib/chess';

export interface PendingMove {
  uci: string;
  fen: string;
  san: string;
  basePly: number;
}

export interface GameState {
  game: GameView | null;
  /** Client time (ms) when `game` was received; clocks count down from here. */
  receivedAt: number;
  loadError: ApiError | null;
  pending: PendingMove | null;
  busy: boolean;
  notice: string | null;
}

/**
 * Loads a game and performs every action against the server. Moves are shown immediately (optimistically) using
 * chess.js, then replaced by the server's authoritative state; if the server rejects a move, the board snaps back
 * to the server's position and the reason is shown.
 */
export function useGame(gameId: string) {
  const [state, setState] = useState<GameState>({
    game: null,
    receivedAt: 0,
    loadError: null,
    pending: null,
    busy: false,
    notice: null,
  });
  // Latest game for async callbacks (e.g. the engine finishing a search) that must not act on a stale closure.
  const gameRef = useRef<GameView | null>(null);
  useLayoutEffect(() => {
    gameRef.current = state.game;
  }, [state.game]);

  /** Accepts a newer server state; ignores anything older than what we already show (e.g. a late socket message). */
  const accept = useCallback((next: GameView, fromSocket = false) => {
    setState((s) => {
      const prev = s.game;
      if (prev && prev.id === next.id) {
        // The version increases with every change, so it orders updates exactly (timestamps can tie).
        if (next.version < prev.version) return s;
        // Older servers sent socket updates without the viewer's seats; keep the ones we know.
        if (fromSocket && next.yourColors.length === 0) next = { ...next, yourColors: prev.yourColors, canUndo: prev.canUndo };
      }
      const pending = s.pending && next.ply > s.pending.basePly ? null : s.pending;
      return { ...s, game: next, receivedAt: Date.now(), loadError: null, pending };
    });
  }, []);

  const reload = useCallback(async () => {
    try {
      accept(await api.getGame(gameId));
    } catch (e) {
      setState((s) => ({ ...s, loadError: e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', 'Could not load the game') }));
    }
  }, [accept, gameId]);

  useEffect(() => {
    setState((s) => ({ ...s, game: null, loadError: null, pending: null }));
    void reload();
  }, [reload]);

  const notify = useCallback((message: string | null) => setState((s) => ({ ...s, notice: message })), []);

  const handleError = useCallback(
    (e: unknown) => {
      const error = e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', 'Something went wrong');
      setState((s) => ({ ...s, pending: null, notice: error.message }));
      // The server's view is authoritative: after any rejection, show exactly what it has.
      void reload();
    },
    [reload],
  );

  const submitMove = useCallback(
    async (uci: string): Promise<boolean> => {
      const game = gameRef.current;
      if (!game || game.status !== 'ACTIVE') return false;
      const local = tryMove(game.fen, uci.slice(0, 2), uci.slice(2, 4), uci[4] as 'q' | undefined);
      if (!local) return false;
      setState((s) => ({ ...s, pending: { uci: local.uci, fen: local.fen, san: local.san, basePly: game.ply }, notice: null }));
      try {
        accept(await api.move(game.id, local.uci, game.ply, game.version));
        return true;
      } catch (e) {
        handleError(e);
        return false;
      }
    },
    [accept, handleError],
  );

  /** Runs any other game action (resign, undo, draw...) and applies the returned state. */
  const act = useCallback(
    async (action: (game: GameView) => Promise<GameView>) => {
      const game = gameRef.current;
      if (!game) return;
      setState((s) => ({ ...s, busy: true, notice: null }));
      try {
        accept(await action(game));
      } catch (e) {
        handleError(e);
      } finally {
        setState((s) => ({ ...s, busy: false }));
      }
    },
    [accept, handleError],
  );

  return { ...state, accept, reload, submitMove, act, notify, gameRef };
}
