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

export type EngineStatus = 'loading' | 'ready' | 'error';

/** Minimal worker surface, so tests can substitute a fake engine. */
export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent | Event) => void) | null;
}

type Listener = (line: string) => void;

interface Job {
  /** Commands that configure and start the search; the last one is a `go`. */
  commands: string[];
  onInfo?: (line: string) => void;
  resolve: (bestmove: string | null) => void;
  cancelled: boolean;
}

export interface SearchHandle<T> {
  result: Promise<T | null>;
  /** Stops the search if it is running and drops it if it is still waiting. Its callbacks never fire again. */
  cancel(): void;
}

const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

export interface EngineTimeouts {
  /** Longest wait for the worker to load and answer `uci` / `isready`. */
  initMs: number;
  /** Longest silence while a search is running. Stockfish prints `info` lines continuously, so silence means stuck. */
  stallMs: number;
}

const DEFAULT_TIMEOUTS: EngineTimeouts = { initMs: 20_000, stallMs: 15_000 };

/**
 * UCI wrapper around Stockfish running in a Web Worker, so searches never block the UI thread.
 *
 * Scheduling is "latest wins": at most one search runs and at most one waits. A new request replaces the waiting one
 * (which resolves to null without ever being sent to the engine) and stops the running one. Stopped and replaced
 * searches are marked cancelled, so a late `info` or `bestmove` from an old position can never reach the UI.
 */
export class StockfishEngine {
  private worker: WorkerLike;
  private listeners = new Set<Listener>();
  private ready: Promise<void>;
  private running: Job | null = null;
  private waiting: Job | null = null;
  private pumping = false;
  private disposed = false;
  status: EngineStatus = 'loading';
  onStatus?: (status: EngineStatus) => void;
  /** Number of `go` commands sent; used by tests and handy when debugging. */
  searchesStarted = 0;
  /** Why the engine failed, for the error message. */
  failure: 'crashed' | 'timeout' | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private readonly timeouts: EngineTimeouts;

  constructor(
    createWorker: () => WorkerLike = () => new Worker(ENGINE_URL) as unknown as WorkerLike,
    timeouts: Partial<EngineTimeouts> = {},
  ) {
    this.timeouts = { ...DEFAULT_TIMEOUTS, ...timeouts };
    this.worker = createWorker();
    this.worker.onmessage = (event: MessageEvent) => {
      const line = typeof event.data === 'string' ? event.data : String(event.data);
      if (this.running) this.arm(this.timeouts.stallMs); // any output while searching proves the worker is alive
      this.listeners.forEach((l) => l(line));
    };
    this.worker.onerror = () => this.fail('crashed');
    this.arm(this.timeouts.initMs);
    this.ready = this.handshake().then(() => {
      this.disarm();
      this.setStatus('ready');
    });
    this.ready.catch(() => undefined);
  }

  /** Fails the engine if nothing arrives in time. Re-armed by output while a search runs. */
  private arm(ms: number) {
    this.disarm();
    if (this.disposed || this.status === 'error') return;
    this.watchdog = setTimeout(() => this.fail('timeout'), ms);
  }

  private disarm() {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  private setStatus(status: EngineStatus) {
    if (this.status === status) return;
    this.status = status;
    this.onStatus?.(status);
  }

  private fail(reason: 'crashed' | 'timeout' = 'crashed') {
    if (this.status === 'error') return;
    this.disarm();
    this.failure = reason;
    // A stuck worker may hold a CPU core; stop it. A new engine is created on restart.
    this.disposed = true;
    try {
      this.worker.terminate();
    } catch {
      /* already gone */
    }
    this.setStatus('error');
    for (const job of [this.running, this.waiting]) {
      if (job) {
        job.cancelled = true;
        job.resolve(null);
      }
    }
    this.running = null;
    this.waiting = null;
    this.listeners.clear();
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
    const ok = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await ok;
  }

  private submit(commands: string[], onInfo?: (line: string) => void): { job: Job; promise: Promise<string | null> } {
    let resolve!: (v: string | null) => void;
    const promise = new Promise<string | null>((r) => (resolve = r));
    const job: Job = { commands, onInfo, resolve, cancelled: false };
    if (this.status === 'error' || this.disposed) {
      resolve(null);
      return { job, promise };
    }
    if (this.waiting) {
      this.waiting.cancelled = true;
      this.waiting.resolve(null);
    }
    this.waiting = job;
    if (this.running) this.cancel(this.running);
    void this.pump();
    return { job, promise };
  }

  private cancel(job: Job) {
    if (job.cancelled) return;
    job.cancelled = true;
    if (job === this.running) this.send('stop');
    if (job === this.waiting) {
      this.waiting = null;
      job.resolve(null);
    }
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      await this.ready;
      while (this.waiting && !this.disposed) {
        const job = this.waiting;
        this.waiting = null;
        this.running = job;
        const done = this.waitFor((l) => l.startsWith('bestmove'));
        const listener: Listener = (line) => {
          if (!job.cancelled && line.startsWith('info')) job.onInfo?.(line);
        };
        this.listeners.add(listener);
        this.arm(this.timeouts.stallMs);
        for (const c of job.commands) {
          if (c.startsWith('go')) this.searchesStarted++;
          this.send(c);
        }
        const line = await done;
        this.listeners.delete(listener);
        this.running = null;
        this.disarm();
        const move = line.split(' ')[1];
        job.resolve(job.cancelled || !move || move === '(none)' ? null : move);
      }
    } catch {
      this.fail('crashed');
    } finally {
      this.pumping = false;
    }
  }

  /** Chooses a move for the given position at a difficulty level. Resolves to a UCI move, or null. */
  bestMove(fen: string, level: number): SearchHandle<string> {
    const s = engineLevel(level);
    const { job, promise } = this.submit([
      `setoption name Skill Level value ${s.skill}`,
      'setoption name MultiPV value 1',
      `position fen ${fen}`,
      `go depth ${s.depth} movetime ${s.moveTimeMs}`,
    ]);
    return { result: promise, cancel: () => this.cancel(job) };
  }

  /**
   * Analyses a position at full strength, reporting the best lines as they deepen.
   * Resolves with the best move when the search reaches the depth, or null if it was cancelled or replaced.
   */
  analyze(fen: string, depth: number, multiPv: number, onUpdate: (lines: EngineLine[]) => void): SearchHandle<string> {
    const whiteToMove = fen.split(' ')[1] === 'w';
    const lines = new Map<number, EngineLine>();
    let lastDepth = 0;
    const { job, promise } = this.submit(
      ['setoption name Skill Level value 20', `setoption name MultiPV value ${multiPv}`, `position fen ${fen}`, `go depth ${depth}`],
      (line) => {
        const parsed = parseInfo(line, whiteToMove);
        if (!parsed || parsed.multipv > multiPv) return;
        // A new depth starts: drop lines from the shallower search that may no longer be in the top N.
        if (parsed.multipv === 1 && parsed.depth > lastDepth) {
          lastDepth = parsed.depth;
          for (const k of [...lines.keys()]) if (k !== 1) lines.delete(k);
        }
        lines.set(parsed.multipv, parsed);
        onUpdate([...lines.values()].sort((a, b) => a.multipv - b.multipv));
      },
    );
    return { result: promise, cancel: () => this.cancel(job) };
  }

  /** Evaluates a position to a fixed depth and returns the final principal line (for the evaluation graph). */
  evaluate(fen: string, depth: number): SearchHandle<{ line: EngineLine; best: string | null }> {
    let last: EngineLine | null = null;
    const handle = this.analyze(fen, depth, 1, (lines) => (last = lines[0] ?? last));
    return {
      result: handle.result.then((best) => (last ? { line: last, best } : null)),
      cancel: handle.cancel,
    };
  }

  terminate() {
    this.disarm();
    this.disposed = true;
    for (const job of [this.running, this.waiting]) job?.resolve(null);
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
  // Bounds come from aspiration windows and are not final scores.
  if (tokens[scoreIndex + 3] === 'lowerbound' || tokens[scoreIndex + 3] === 'upperbound') return null;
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
