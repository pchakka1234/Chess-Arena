import { getPlayerToken } from '../lib/playerToken';
import type { Color, CreateGameRequest, GameSummary, GameView, Stats } from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        'X-Player-Token': getPlayerToken(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
  }
  const text = await response.text();
  const data = text ? safeJson(text) : null;
  if (!response.ok) {
    const code = (data as { code?: string } | null)?.code ?? 'HTTP_' + response.status;
    const message = (data as { message?: string } | null)?.message ?? 'The server could not complete that request.';
    throw new ApiError(response.status, code, message);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const api = {
  createGame: (body: CreateGameRequest) => request<GameView>('POST', '/api/games', body),
  getGame: (id: string) => request<GameView>('GET', `/api/games/${encodeURIComponent(id)}`),
  listGames: (limit = 100) => request<GameSummary[]>('GET', `/api/games?limit=${limit}`),
  stats: () => request<Stats>('GET', '/api/stats'),
  move: (id: string, uci: string, expectedPly: number) =>
    request<GameView>('POST', `/api/games/${id}/moves`, { uci, expectedPly }),
  undo: (id: string, expectedPly: number) => request<GameView>('POST', `/api/games/${id}/undo`, { expectedPly }),
  resign: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/resign`, { color }),
  offerDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/offer`, { color }),
  acceptDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/accept`, { color }),
  declineDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/decline`, { color }),
  claimDraw: (id: string) => request<GameView>('POST', `/api/games/${id}/draw/claim`),
  flag: (id: string) => request<GameView>('POST', `/api/games/${id}/flag`),
  getRoom: (code: string) => request<GameView>('GET', `/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, playerName: string) =>
    request<GameView>('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { playerName }),
  pgnUrl: (id: string) => `/api/games/${id}/pgn`,
};
