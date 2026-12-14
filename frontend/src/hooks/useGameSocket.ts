import { useEffect, useRef, useState } from 'react';
import type { GameView } from '../api/types';
import { getPlayerToken } from '../lib/playerToken';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';
export interface Presence {
  white: boolean;
  black: boolean;
}

/**
 * Subscribes to live updates for an online game. Reconnects with backoff, and the server sends the full current
 * state on every (re)connect, so a dropped connection or a refreshed tab always resynchronises.
 */
export function useGameSocket(gameId: string, enabled: boolean, onGame: (game: GameView) => void) {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [presence, setPresence] = useState<Presence | null>(null);
  const onGameRef = useRef(onGame);
  useEffect(() => {
    onGameRef.current = onGame;
  }, [onGame]);

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let attempts = 0;
    let closed = false;
    let retryTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws/games/${gameId}`);
      socket.onopen = () => {
        attempts = 0;
        setStatus('open');
        socket?.send(JSON.stringify({ type: 'hello', token: getPlayerToken() }));
        pingTimer = window.setInterval(() => socket?.send(JSON.stringify({ type: 'ping' })), 25_000);
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'game') onGameRef.current(message.game);
          if (message.type === 'presence') setPresence({ white: message.white, black: message.black });
        } catch {
          // Ignore malformed frames; the next full state message will resynchronise.
        }
      };
      socket.onclose = (event) => {
        window.clearInterval(pingTimer);
        if (closed) return;
        // 1003/1008: the server refused this socket (unknown game, not a player). Retrying cannot help.
        if (event.code === 1003 || event.code === 1008) {
          setStatus('closed');
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(10_000, 500 * 2 ** attempts++);
        retryTimer = window.setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      closed = true;
      window.clearTimeout(retryTimer);
      window.clearInterval(pingTimer);
      socket?.close();
    };
  }, [gameId, enabled]);

  return { status, presence };
}
