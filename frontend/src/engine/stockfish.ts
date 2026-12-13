import { engineLevel } from './levels';

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Centipawns from White's point of view, or null when a mate score is given. */
  cp: number | null;
  /** Moves to mate from White's point of view (positive: White mates). */
  mate: number | null;
  pv: string[];
}

type Listener = (line: string) => void;

const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

/**
 * Thin UCI wrapper around Stockfish running in a Web Worker, so searches never block the UI thread.
 * Only one search runs at a time: starting a new one stops the previous search and waits for it to finish,
 * which guarantees a late "bestmove" from an old position can never be mistaken for the current one.
 */
export class StockfishEngine {
  private worker: Worker;
  private listeners = new Set<Listener>();
  private ready: Promise<void>;
  private current: Promise<unknown> = Promise.resolve();
  private searching = false;
  private disposed = false;

  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.worker.onmessage = (event: MessageEvent) => {
      const line = typeof event.data === 'string' ? event.data : String(event.data);
      this.listeners.forEach((l) => l(line));
    };
    this.ready = this.handshake();
  }

  private send(command: string) {
    if (!this.disposed) this.worker.postMessage(command);
  }

  private waitFor(predicate: (line: string) => boolean): Promise<string> {
    return new Promise((resolve) => {
      const listener = (line: string) => {
        if (predicate(line)) {
          this.listeners.delete(listener);
          resolve(line);
        }
      };
      this.listeners.add(listener);
    });
  }

  private async handshake() {
    const uciOk = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await uciOk;
    await this.isReady();
  }

  private async isReady() {
    const ok = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await ok;
  }

  /** Stops any running search and waits until the engine is idle. */
  async stop(): Promise<void> {
    if (this.searching) this.send('stop');
    await this.current.catch(() => undefined);
  }

  /** Queues a search after stopping the current one; `current` is set synchronously so calls can never overlap. */
  private schedule<T>(run: () => Promise<T>): Promise<T> {
    if (this.searching) this.send('stop');
    const previous = this.current.catch(() => undefined);
    const next = previous.then(() => this.ready).then(run);
    this.current = next;
    return next;
  }

  /** Chooses a move for the given position at a difficulty level. Resolves to a UCI move, or null if none. */
  bestMove(fen: string, level: number): Promise<string | null> {
    const settings = engineLevel(level);
    return this.schedule(async () => {
      this.send(`setoption name Skill Level value ${settings.skill}`);
      this.send('setoption name MultiPV value 1');
      await this.isReady();
      const done = this.waitFor((l) => l.startsWith('bestmove'));
      this.searching = true;
      this.send(`position fen ${fen}`);
      this.send(`go depth ${settings.depth} movetime ${settings.moveTimeMs}`);
      const line = await done;
      this.searching = false;
      const move = line.split(' ')[1];
      return move && move !== '(none)' ? move : null;
    });
  }

  /**
   * Analyses a position at full strength, reporting the best lines as they deepen.
   * Resolves when the search reaches the requested depth or is stopped.
   */
  analyze(fen: string, depth: number, multiPv: number, onUpdate: (lines: EngineLine[]) => void): Promise<void> {
    const whiteToMove = fen.split(' ')[1] === 'w';
    const lines = new Map<number, EngineLine>();
    return this.schedule(async () => {
      this.send('setoption name Skill Level value 20');
      this.send(`setoption name MultiPV value ${multiPv}`);
      await this.isReady();
      const listener: Listener = (line) => {
        const parsed = parseInfo(line, whiteToMove);
        if (parsed) {
          lines.set(parsed.multipv, parsed);
          onUpdate([...lines.values()].sort((a, b) => a.multipv - b.multipv));
        }
      };
      this.listeners.add(listener);
      const done = this.waitFor((l) => l.startsWith('bestmove'));
      this.searching = true;
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth}`);
      await done;
      this.searching = false;
      this.listeners.delete(listener);
    });
  }

  terminate() {
    this.disposed = true;
    this.listeners.clear();
    this.worker.terminate();
  }
}

export function parseInfo(line: string, whiteToMove: boolean): EngineLine | null {
  if (!line.startsWith('info') || !line.includes(' pv ') || line.includes('currmove')) return null;
  const tokens = line.split(' ');
  const value = (key: string) => {
    const i = tokens.indexOf(key);
    return i >= 0 ? tokens[i + 1] : undefined;
  };
  const depth = Number(value('depth') ?? 0);
  const multipv = Number(value('multipv') ?? 1);
  const scoreIndex = tokens.indexOf('score');
  if (scoreIndex < 0) return null;
  const sign = whiteToMove ? 1 : -1;
  const kind = tokens[scoreIndex + 1];
  const raw = Number(tokens[scoreIndex + 2]);
  const pv = tokens.slice(tokens.indexOf('pv') + 1);
  return {
    multipv,
    depth,
    cp: kind === 'cp' ? raw * sign : null,
    mate: kind === 'mate' ? raw * sign : null,
    pv,
  };
}
