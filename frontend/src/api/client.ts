import { downloadText } from '../lib/download';
import { getPlayerToken } from '../lib/playerToken';
import type { Color, CreateGameRequest, GameSummary, GameView, RoomView, Stats } from './types';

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
  move: (id: string, uci: string, expectedPly: number, expectedVersion: number) =>
    request<GameView>('POST', `/api/games/${id}/moves`, { uci, expectedPly, expectedVersion }),
  undo: (id: string, expectedPly: number, expectedVersion: number) =>
    request<GameView>('POST', `/api/games/${id}/undo`, { expectedPly, expectedVersion }),
  requestRematch: (id: string) => request<GameView>('POST', `/api/games/${id}/rematch`),
  declineRematch: (id: string) => request<GameView>('POST', `/api/games/${id}/rematch/decline`),
  resign: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/resign`, { color }),
  offerDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/offer`, { color }),
  acceptDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/accept`, { color }),
  declineDraw: (id: string, color?: Color) => request<GameView>('POST', `/api/games/${id}/draw/decline`, { color }),
  claimDraw: (id: string) => request<GameView>('POST', `/api/games/${id}/draw/claim`),
  flag: (id: string) => request<GameView>('POST', `/api/games/${id}/flag`),
  getRoom: (code: string) => request<RoomView>('GET', `/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, playerName: string) =>
    request<GameView>('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { playerName }),
  /** Games are private to their players, so the PGN is fetched with the player token and saved from memory. */
  downloadPgn: async (id: string) => {
    let response: Response;
    try {
      response = await fetch(`/api/games/${id}/pgn`, { headers: { 'X-Player-Token': getPlayerToken() } });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
    }
    if (!response.ok) throw new ApiError(response.status, 'HTTP_' + response.status, 'Could not download the PGN.');
    downloadText(`chess-arena-${id.slice(0, 8)}.pgn`, await response.text(), 'application/x-chess-pgn');
  },
};
