import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { countGames, parsePgn, validateFen, ImportError } from './pgn';
import { continuationPgn, createTree, hasVariations, mainline, pathTo, toMovetext, toPgn, treeReducer, type AnalysisTree, type TreeAction } from './tree';

const START = new Chess().fen();

function seed(sans: string[]) {
  const chess = new Chess();
  return sans.map((san) => {
    const m = chess.move(san);
    return { san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: chess.fen() };
  });
}

const run = (tree: AnalysisTree, ...actions: TreeAction[]) => actions.reduce(treeReducer, tree);
const current = (t: AnalysisTree) => t.nodes[t.currentId];

describe('analysis tree', () => {
  const game = () => createTree(START, seed(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), true);

  it('builds the game as a locked main line and starts at the root', () => {
    const t = game();
    expect(mainline(t).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(t.currentId).toBe(t.rootId);
    expect(mainline(t).every((n) => n.mainline)).toBe(true);
  });

  it('branches from an earlier position without touching the main line', () => {
    let t = run(game(), { type: 'forward' }, { type: 'forward' }); // after 1...e5
    t = run(t, { type: 'play', uci: 'f1c4' }); // 2. Bc4 instead of 2. Nf3
    expect(current(t).san).toBe('Bc4');
    expect(current(t).mainline).toBe(false);
    expect(current(t).ply).toBe(3);
    expect(mainline(t).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    // The variation sits after the main continuation.
    const parent = t.nodes[current(t).parentId!];
    expect(parent.children.map((c) => t.nodes[c].san)).toEqual(['Nf3', 'Bc4']);
  });

  it('gives two nodes at the same ply different ids', () => {
    let t = run(game(), { type: 'forward' }, { type: 'forward' }, { type: 'play', uci: 'f1c4' });
    const bc4 = t.currentId;
    t = run(t, { type: 'back' }, { type: 'forward' });
    // forward returns to the remembered continuation (Bc4), not blindly to the main line
    expect(t.currentId).toBe(bc4);
    const nf3 = mainline(t)[2];
    expect(nf3.ply).toBe(t.nodes[bc4].ply);
    expect(nf3.id).not.toBe(bc4);
  });

  it('reuses an existing child instead of duplicating it', () => {
    let t = run(game(), { type: 'forward' });
    const before = Object.keys(t.nodes).length;
    t = run(t, { type: 'play', uci: 'e7e5' });
    expect(current(t).mainline).toBe(true);
    expect(Object.keys(t.nodes).length).toBe(before);
    t = run(t, { type: 'back' }, { type: 'play', uci: 'c7c5' }, { type: 'back' }, { type: 'play', uci: 'c7c5' });
    expect(Object.keys(t.nodes).length).toBe(before + 1);
  });

  it('supports nested variations and exports them as RAV', () => {
    let t = run(game(), { type: 'forward' }); // 1. e4
    t = run(t, { type: 'play', uci: 'c7c5' }, { type: 'play', uci: 'g1f3' }, { type: 'play', uci: 'd7d6' }); // 1...c5 2.Nf3 d6
    t = run(t, { type: 'back' }, { type: 'play', uci: 'b8c6' }); // nested 2...Nc6
    expect(pathTo(t, t.currentId).map((n) => n.san)).toEqual([null, 'e4', 'c5', 'Nf3', 'Nc6']);
    expect(toMovetext(t)).toBe('1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6)) 2. Nf3 Nc6 3. Bb5');
  });

  it('ignores illegal moves', () => {
    const t = game();
    expect(run(t, { type: 'play', uci: 'e2e5' })).toBe(t);
  });

  it('steps back to the parent and cycles sibling variations', () => {
    let t = run(game(), { type: 'forward' }, { type: 'play', uci: 'c7c5' });
    t = run(t, { type: 'back' }, { type: 'play', uci: 'e7e6' });
    expect(current(t).san).toBe('e6');
    t = run(t, { type: 'sibling', delta: 1 });
    expect(current(t).san).toBe('e5');
    t = run(t, { type: 'sibling', delta: -1 });
    expect(current(t).san).toBe('e6');
    t = run(t, { type: 'back' });
    expect(current(t).san).toBe('e4');
  });

  it('deletes a variation but never the game', () => {
    let t = run(game(), { type: 'forward' }, { type: 'play', uci: 'c7c5' }, { type: 'play', uci: 'g1f3' });
    const c5 = t.nodes[current(t).parentId!].id;
    t = run(t, { type: 'deleteFrom', id: c5 });
    expect(hasVariations(t)).toBe(false);
    expect(current(t).san).toBe('e4');
    const e4 = mainline(t)[0].id;
    expect(run(t, { type: 'deleteFrom', id: e4 })).toBe(t);
  });

  it('clears all variations and returns to the main line', () => {
    let t = run(game(), { type: 'forward' }, { type: 'forward' }, { type: 'play', uci: 'f1c4' }, { type: 'play', uci: 'g8f6' });
    t = run(t, { type: 'returnToMainline' });
    expect(current(t).san).toBe('e5');
    t = run(t, { type: 'goto', id: Object.values(t.nodes).find((n) => n.san === 'Nf6')!.id }, { type: 'clearVariations' });
    expect(hasVariations(t)).toBe(false);
    expect(current(t).san).toBe('e5');
  });

  it('plays an engine line, reusing what exists', () => {
    let t = game();
    t = run(t, { type: 'playLine', from: t.rootId, ucis: ['e2e4', 'c7c5', 'g1f3'] });
    expect(pathTo(t, t.currentId).map((n) => n.san)).toEqual([null, 'e4', 'c5', 'Nf3']);
    expect(Object.values(t.nodes).filter((n) => n.san === 'e4')).toHaveLength(1);
  });

  it('extends the main line in an unlocked tree and promotes variations', () => {
    let t = createTree(START);
    t = run(t, { type: 'play', uci: 'd2d4' }, { type: 'play', uci: 'g8f6' });
    expect(mainline(t).map((n) => n.san)).toEqual(['d4', 'Nf6']);
    t = run(t, { type: 'back' }, { type: 'play', uci: 'd7d5' });
    expect(current(t).mainline).toBe(false);
    t = run(t, { type: 'promote', id: t.currentId });
    expect(mainline(t).map((n) => n.san)).toEqual(['d4', 'd5']);
  });

  it('collapses and expands a node, expanding when a hidden move is selected', () => {
    let t = run(game(), { type: 'forward' });
    const e4 = t.currentId;
    t = run(t, { type: 'play', uci: 'c7c5' }, { type: 'toggleCollapse', id: e4 });
    expect(t.nodes[e4].collapsed).toBe(true);
    const c5 = Object.values(t.nodes).find((n) => n.san === 'c5')!.id;
    t = run(t, { type: 'goto', id: c5 });
    expect(t.nodes[e4].collapsed).toBe(false);
  });

  it('uses Black move numbers for a position with Black to move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    let t = createTree(fen);
    t = run(t, { type: 'play', uci: 'e7e5' }, { type: 'play', uci: 'g1f3' });
    expect(toMovetext(t)).toBe('1... e5 2. Nf3');
    expect(toPgn(t, { Event: 'Test' })).toContain('[FEN "' + fen + '"]');
  });
});

describe('PGN import', () => {
  it('reads nested variations, comments and NAGs', () => {
    const { tree, headers } = parsePgn(
      '[White "A"]\n[Black "B"]\n\n1. e4 {best by test} e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 $1 Nc6! 1-0',
    );
    expect(headers.White).toBe('A');
    expect(mainline(tree).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    // Comments and NAGs are kept ("!" is written as its NAG, $1).
    expect(toMovetext(tree)).toBe('1. e4 {best by test} 1... e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 $1 Nc6 $1');
  });

  it('round-trips its own export', () => {
    const text = '1. d4 d5 (1... Nf6 2. c4 (2. Nf3 g6) 2... e6) (1... f5) 2. c4 *';
    const { tree } = parsePgn(text);
    expect(parsePgn(toPgn(tree, {})).tree.nodes).toBeDefined();
    expect(toMovetext(parsePgn(toPgn(tree, {})).tree)).toBe(toMovetext(tree));
  });

  it('starts from a FEN header', () => {
    const { tree } = parsePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7 *');
    expect(mainline(tree).map((n) => n.san)).toEqual(['e4', 'Kd7']);
  });

  it('rejects illegal moves, unbalanced variations and oversize input', () => {
    expect(() => parsePgn('1. e4 e5 2. Ke3')).toThrow(/Ke3/);
    expect(() => parsePgn('1. e4 (1. d4')).toThrow(ImportError);
    expect(() => parsePgn('1. e4 ' + 'x'.repeat(200_001))).toThrow(/too large/);
    expect(() => parsePgn('hello')).toThrow(ImportError);
  });

  it('validates FENs', () => {
    expect(validateFen('  4k3/8/8/8/8/8/8/4K3   w - - 0 1 ')).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(() => validateFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(ImportError);
    expect(() => validateFen('')).toThrow(ImportError);
  });
});

describe('PGN round trips and edge cases', () => {
  const strip = (pgn: string) => pgn.split('\n\n').slice(1).join(' ').replace(/\s+/g, ' ').trim();

  it('takes headers only from the imported game and can import any game of several', () => {
    const text = `[Event "First"]
[White "A"]

1. e4 e5 1-0

[Event "Second"]
[Black "B"]

1. d4 d5 2. c4 0-1`;
    expect(countGames(text)).toBe(2);
    const first = parsePgn(text);
    expect(first.headers).toEqual({ Event: 'First', White: 'A' });
    expect(first.gameCount).toBe(2);
    expect(mainline(first.tree).map((n) => n.san)).toEqual(['e4', 'e5']);
    const second = parsePgn(text, 1);
    expect(second.headers).toEqual({ Event: 'Second', Black: 'B' });
    expect(mainline(second.tree).map((n) => n.san)).toEqual(['d4', 'd5', 'c4']);
    expect(() => parsePgn(text, 2)).toThrow(ImportError);
  });

  it('keeps comments, NAGs and suffix annotations through repeated import and export', () => {
    const text = '{Opening notes} 1. e4 $1 {best by test} e5 2. Nf3!? ({Also} 2. Bc4 Nf6 $6) 2... Nc6 3. Bb5?! a6 *';
    const once = toPgn(parsePgn(text).tree, { Event: 'x' });
    expect(strip(once)).toBe(
      '{Opening notes} 1. e4 $1 {best by test} 1... e5 2. Nf3 $5 ({Also} 2. Bc4 Nf6 $6) 2... Nc6 3. Bb5 $6 a6 *',
    );
    const twice = toPgn(parsePgn(once).tree, { Event: 'x' });
    const thrice = toPgn(parsePgn(twice).tree, { Event: 'x' });
    expect(twice).toBe(once);
    expect(thrice).toBe(once);
  });

  it('numbers moves correctly from a Black-to-move position and keeps promotions', () => {
    const fen = '8/1P6/8/8/8/2k5/8/K7 b - - 0 41';
    const text = `[SetUp "1"]\n[FEN "${fen}"]\n\n41... Kb4 (41... Kd4 42. b8=N) 42. b8=Q+ Ka4 *`;
    const parsed = parsePgn(text);
    const out = toPgn(parsed.tree, {});
    expect(out).toContain(`[FEN "${fen}"]`);
    expect(strip(out)).toBe('41... Kb4 (41... Kd4 42. b8=N) 42. b8=Q+ Ka4 *');
    expect(toPgn(parsePgn(out).tree, {})).toBe(out);
  });

  it('exports analysis after the last game move separately, never inside the game', () => {
    let tree = createTree(START, seed(['e4', 'e5']), true);
    tree = treeReducer(tree, { type: 'last' });
    tree = treeReducer(tree, { type: 'play', uci: 'g1f3' });
    tree = treeReducer(tree, { type: 'play', uci: 'b8c6' });
    expect(strip(toPgn(tree, {}, '1/2-1/2'))).toBe('1. e4 e5 1/2-1/2');
    const cont = continuationPgn(tree, { Event: 'Continuation' })!;
    expect(cont).toContain('[SetUp "1"]');
    expect(cont).toContain(`[FEN "${mainline(tree).at(-1)!.fen}"]`);
    expect(strip(cont)).toBe('2. Nf3 Nc6 *');
    expect(mainline(parsePgn(cont).tree).map((n) => n.san)).toEqual(['Nf3', 'Nc6']);
    expect(continuationPgn(createTree(START, seed(['e4']), true), {})).toBeNull();
  });
});

describe('FEN validation messages', () => {
  it('says "Invalid FEN" once, not twice', () => {
    for (const fen of ['garbage', '8/8/8/8/8/8/8/4K3 w - - 0 1']) {
      let message = '';
      try {
        validateFen(fen);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/^Invalid FEN: /);
      expect(message).not.toMatch(/Invalid FEN:.*Invalid FEN/);
    }
  });
});

describe('illegal positions from a FEN', () => {
  it('drops castling rights without a king and rook at home', () => {
    expect(validateFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1').split(' ')[2]).toBe('-');
  });
  it('rejects a position where the side not to move is in check', () => {
    expect(() => validateFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')).toThrow(ImportError);
  });
  it('skips e.p. remarks and reports null moves', () => {
    expect(() => parsePgn('1. e4 d5 2. e5 f5 3. exf6 e.p. *')).not.toThrow();
    expect(() => parsePgn('1. e4 -- 2. d4 *')).toThrow(/Null moves/);
  });
});
