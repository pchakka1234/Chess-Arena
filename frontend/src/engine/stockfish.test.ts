import { vi } from 'vitest';
import { parseInfo, StockfishEngine } from './stockfish';

describe('UCI info parsing', () => {
  it('reports scores from White’s point of view', () => {
    const line = 'info depth 12 seldepth 16 multipv 2 score cp 35 nodes 1000 nps 1 time 1 pv e7e5 g1f3';
    expect(parseInfo(line, true)).toMatchObject({ depth: 12, multipv: 2, cp: 35, mate: null, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo(line, false)?.cp).toBe(-35);
  });

  it('parses mate scores and ignores lines without a principal variation', () => {
    expect(parseInfo('info depth 5 multipv 1 score mate 2 pv d8h4', false)?.mate).toBe(-2);
    expect(parseInfo('info depth 5 currmove e2e4 currmovenumber 1', true)).toBeNull();
    expect(parseInfo('bestmove e2e4', true)).toBeNull();
  });
});

describe('StockfishEngine scheduling', () => {
  /** A fake UCI engine: answers the handshake, and lets the test decide when each search finishes. */
  class FakeWorker {
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    sent: string[] = [];
    searching = false;
    emit(line: string) {
      this.onmessage?.({ data: line } as MessageEvent);
    }
    postMessage(cmd: string) {
      this.sent.push(cmd);
      queueMicrotask(() => {
        if (cmd === 'uci') this.emit('uciok');
        else if (cmd === 'isready') this.emit('readyok');
        else if (cmd.startsWith('go')) this.searching = true;
        else if (cmd === 'stop' && this.searching) this.finish('e2e4');
      });
    }
    finish(move: string) {
      this.searching = false;
      this.emit(`bestmove ${move}`);
    }
    terminate() {}
  }

  const flush = () => new Promise((r) => setTimeout(r, 0));
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('drops a waiting search when a newer one arrives, and never reports a stale position', async () => {
    const fake = new FakeWorker();
    const engine = new StockfishEngine(() => fake);
    const seen: string[] = [];
    const a = engine.analyze(START, 18, 1, () => seen.push('a'));
    await flush();
    expect(engine.searchesStarted).toBe(1);
    // B is queued behind A, then C replaces B before A has finished stopping.
    const b = engine.analyze(AFTER_E4, 18, 1, () => seen.push('b'));
    const c = engine.analyze(AFTER_E4, 18, 1, () => seen.push('c'));
    // A late info line from A (sent before it saw "stop") must be ignored.
    fake.emit('info depth 10 multipv 1 score cp 20 pv e2e4');
    expect(await a.result).toBeNull();
    expect(await b.result).toBeNull();
    await flush();
    expect(engine.searchesStarted).toBe(2); // B was never sent to the engine
    fake.emit('info depth 10 multipv 1 score cp -20 pv e7e5');
    fake.finish('e7e5');
    expect(await c.result).toBe('e7e5');
    expect(seen).toEqual(['c']);
    expect(fake.sent.filter((s) => s.startsWith('position'))).toEqual([`position fen ${START}`, `position fen ${AFTER_E4}`]);
  });

  it('cancels a search without starting another', async () => {
    const fake = new FakeWorker();
    const engine = new StockfishEngine(() => fake);
    const updates: number[] = [];
    const a = engine.analyze(START, 18, 3, (l) => updates.push(l.length));
    await flush();
    a.cancel();
    expect(await a.result).toBeNull();
    fake.emit('info depth 3 multipv 1 score cp 10 pv d2d4');
    expect(updates).toEqual([]);
    expect(engine.searchesStarted).toBe(1);
  });

  it('fails pending searches when the worker errors', async () => {
    const fake = new FakeWorker();
    const engine = new StockfishEngine(() => fake);
    const statuses: string[] = [];
    engine.onStatus = (s) => statuses.push(s);
    const a = engine.bestMove(START, 3);
    await flush();
    fake.onerror?.(new Event('error'));
    expect(await a.result).toBeNull();
    expect(engine.status).toBe('error');
    expect(await engine.analyze(START, 10, 1, () => {}).result).toBeNull();
    expect(statuses).toContain('error');
  });
});

describe('StockfishEngine timeouts', () => {
  class SilentWorker {
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    terminated = false;
    answer = true;
    postMessage(cmd: string) {
      if (!this.answer) return;
      const reply = cmd === 'uci' ? 'uciok' : cmd === 'isready' ? 'readyok' : null;
      if (reply) queueMicrotask(() => this.onmessage?.({ data: reply } as MessageEvent));
    }
    terminate() {
      this.terminated = true;
    }
  }

  it('fails and stops the worker when it never finishes loading', async () => {
    vi.useFakeTimers();
    const worker = new SilentWorker();
    worker.answer = false;
    const engine = new StockfishEngine(() => worker, { initMs: 1000, stallMs: 500 });
    const result = engine.bestMove('8/8/8/8/8/8/8/K6k w - - 0 1', 1).result;
    await vi.advanceTimersByTimeAsync(1001);
    expect(engine.status).toBe('error');
    expect(engine.failure).toBe('timeout');
    expect(worker.terminated).toBe(true);
    await expect(result).resolves.toBeNull();
    vi.useRealTimers();
  });

  it('fails a search that goes silent instead of waiting forever', async () => {
    vi.useFakeTimers();
    const worker = new SilentWorker(); // answers the handshake, then never prints a search result
    const engine = new StockfishEngine(() => worker, { initMs: 1000, stallMs: 500 });
    const result = engine.analyze('8/8/8/8/8/8/8/K6k w - - 0 1', 10, 1, () => undefined).result;
    await vi.advanceTimersByTimeAsync(10);
    expect(engine.status).toBe('ready');
    await vi.advanceTimersByTimeAsync(600);
    expect(engine.status).toBe('error');
    await expect(result).resolves.toBeNull();
    // Later requests resolve at once instead of hanging.
    await expect(engine.bestMove('8/8/8/8/8/8/8/K6k w - - 0 1', 1).result).resolves.toBeNull();
    vi.useRealTimers();
  });
});
