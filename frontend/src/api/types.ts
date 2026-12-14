export type Color = 'WHITE' | 'BLACK';
export type GameMode = 'LOCAL' | 'COMPUTER' | 'ONLINE';
export type GameStatus = 'WAITING_FOR_OPPONENT' | 'ACTIVE' | 'FINISHED';
export type GameResult = 'WHITE_WIN' | 'BLACK_WIN' | 'DRAW';
export type Termination =
  | 'CHECKMATE'
  | 'STALEMATE'
  | 'INSUFFICIENT_MATERIAL'
  | 'FIVEFOLD_REPETITION'
  | 'SEVENTY_FIVE_MOVE_RULE'
  | 'THREEFOLD_REPETITION'
  | 'FIFTY_MOVE_RULE'
  | 'RESIGNATION'
  | 'DRAW_AGREEMENT'
  | 'TIMEOUT'
  | 'TIMEOUT_VS_INSUFFICIENT_MATERIAL';

export interface PlayerView {
  name: string;
  computer: boolean;
  joined: boolean;
}

export interface MoveView {
  ply: number;
  color: Color;
  san: string;
  uci: string;
  fen: string;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
}

export interface ClockView {
  initialMs: number;
  incrementMs: number;
  whiteMs: number;
  blackMs: number;
  running: Color | null;
  serverTime: string;
}

export interface GameView {
  id: string;
  mode: GameMode;
  status: GameStatus;
  result: GameResult | null;
  termination: Termination | null;
  white: PlayerView;
  black: PlayerView;
  computerLevel: number | null;
  roomCode: string | null;
  initialFen: string;
  fen: string;
  ply: number;
  sideToMove: Color;
  inCheck: boolean;
  moves: MoveView[];
  clock: ClockView | null;
  drawOfferedBy: Color | null;
  threefoldClaimable: boolean;
  fiftyMoveClaimable: boolean;
  yourColors: Color[];
  canUndo: boolean;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  /** Increases with every change; sent back with moves so a stale view is always detected. */
  version: number;
  rematchOfferedBy: Color | null;
  rematchDeclined: boolean;
  rematchGameId: string | null;
}

export interface GameSummary {
  id: string;
  mode: GameMode;
  status: GameStatus;
  result: GameResult | null;
  termination: Termination | null;
  whiteName: string;
  blackName: string;
  yourColors: Color[];
  ply: number;
  fen: string;
  timeControl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WinLossRecord {
  wins: number;
  losses: number;
  draws: number;
}

export interface Stats {
  totalGames: number;
  finishedGames: number;
  activeGames: number;
  vsComputer: WinLossRecord;
  online: WinLossRecord;
  local: { whiteWins: number; blackWins: number; draws: number };
}

export interface TimeControl {
  initialSeconds: number;
  incrementSeconds: number;
}

export interface CreateGameRequest {
  mode: GameMode;
  whiteName?: string;
  blackName?: string;
  playerName?: string;
  color?: Color | 'RANDOM';
  computerLevel?: number;
  timeControl?: TimeControl | null;
}

/** What a room code shows before joining; see the backend's RoomView. */
export interface RoomView {
  code: string;
  status: GameStatus;
  hostName: string | null;
  openSeat: Color | null;
  initialMs: number | null;
  incrementMs: number | null;
  seated: boolean;
  gameId: string | null;
}
