import { Chess } from 'chess.js';

/**
 * The analysis tree: every position explored after (or without) a game, as nodes linked by id.
 *
 * - Nodes are keyed by a generated id, never by ply, because the same ply exists once per variation.
 * - `children[0]` is the main continuation of a node; the rest are alternatives in the order they were added.
 * - `mainline` marks the moves of the actual game. When the tree is `locked` (a saved game is being reviewed) those
 *   flags never change, so analysis can never be confused with what was played. An unlocked tree (the standalone
 *   board) treats its first line as the main line and lets it change when lines are deleted.
 *
 * Everything here is pure and synchronous: the reducer returns new objects and never talks to the server.
 */
export interface TreeNode {
  id: string;
  parentId: string | null;
  children: string[];
  fen: string;
  /** Null for the root. */
  san: string | null;
  uci: string | null;
  /** Half-moves from the tree's starting position. */
  ply: number;
  /** The full-move number of this move, as printed in PGN. */
  moveNumber: number;
  /** Colour that made this move; null for the root. */
  color: 'w' | 'b' | null;
  mainline: boolean;
  collapsed: boolean;
  /** PGN annotations kept from an import so they survive a later export. */
  nags?: number[];
  /** Comment after this move (or, on the root, before the first move). */
  comment?: string;
  /** Comment written before this move, e.g. at the start of a variation. */
  preComment?: string;
}

export interface AnalysisTree {
  nodes: Record<string, TreeNode>;
  rootId: string;
  currentId: string;
  /** Child chosen when stepping forward from a node: the last one visited there. */
  preferred: Record<string, string>;
  locked: boolean;
  nextId: number;
}

export interface SeedMove {
  uci: string;
  san: string;
  fen: string;
}

/** Hard limits so pasted input or long sessions cannot grow without bound. */
export const MAX_NODES = 5000;

export function createTree(initialFen: string, moves: SeedMove[] = [], locked = false): AnalysisTree {
  const root: TreeNode = {
    id: 'n0',
    parentId: null,
    children: [],
    fen: initialFen,
    san: null,
    uci: null,
    ply: 0,
    moveNumber: Number(initialFen.split(' ')[5] ?? 1) || 1,
    color: null,
    mainline: true,
    collapsed: false,
  };
  let tree: AnalysisTree = { nodes: { n0: root }, rootId: 'n0', currentId: 'n0', preferred: {}, locked, nextId: 1 };
  for (const m of moves) {
    const parent = tree.nodes[tree.currentId];
    tree = addChild(tree, parent, { uci: m.uci, san: m.san, fen: m.fen }, true);
  }
  return { ...tree, currentId: tree.rootId };
}

function moveNumberOf(parent: TreeNode): number {
  // The parent's FEN says whose move it is and the full-move counter, which is exactly the PGN number.
  const parts = parent.fen.split(' ');
  return Number(parts[5] ?? 1) || 1;
}

function addChild(tree: AnalysisTree, parent: TreeNode, move: SeedMove, mainline: boolean): AnalysisTree {
  const id = `n${tree.nextId}`;
  const color = parent.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const node: TreeNode = {
    id,
    parentId: parent.id,
    children: [],
    fen: move.fen,
    san: move.san,
    uci: move.uci,
    ply: parent.ply + 1,
    moveNumber: moveNumberOf(parent),
    color,
    mainline,
    collapsed: false,
  };
  const children = mainline ? [id, ...parent.children] : [...parent.children, id];
  return {
    ...tree,
    nodes: { ...tree.nodes, [id]: node, [parent.id]: { ...parent, children } },
    currentId: id,
    nextId: tree.nextId + 1,
  };
}

/** Applies a UCI move from a FEN, or returns null if it is illegal. */
export function applyUci(fen: string, uci: string): SeedMove | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { uci: move.from + move.to + (move.promotion ?? ''), san: move.san, fen: chess.fen() };
  } catch {
    return null;
  }
}

export type TreeAction =
  | { type: 'reset'; tree: AnalysisTree }
  | { type: 'play'; uci: string }
  | { type: 'playLine'; from: string; ucis: string[] }
  | { type: 'goto'; id: string }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'first' }
  | { type: 'last' }
  | { type: 'sibling'; delta: 1 | -1 }
  | { type: 'deleteFrom'; id: string }
  | { type: 'clearVariations' }
  | { type: 'returnToMainline' }
  | { type: 'toggleCollapse'; id: string }
  | { type: 'promote'; id: string };

export function treeReducer(tree: AnalysisTree, action: TreeAction): AnalysisTree {
  switch (action.type) {
    case 'reset':
      return action.tree;
    case 'play':
      return play(tree, tree.currentId, action.uci);
    case 'playLine': {
      // Plays a sequence (e.g. an engine line up to the clicked move), reusing nodes that already exist.
      if (!tree.nodes[action.from]) return tree;
      let next = { ...tree, currentId: action.from };
      for (const uci of action.ucis) {
        const before = next.currentId;
        next = play(next, next.currentId, uci);
        if (next.currentId === before) break;
      }
      return next;
    }
    case 'goto':
      return tree.nodes[action.id] ? select(tree, action.id) : tree;
    case 'back': {
      const parentId = tree.nodes[tree.currentId].parentId;
      return parentId ? select(tree, parentId) : tree;
    }
    case 'forward': {
      const node = tree.nodes[tree.currentId];
      const preferred = tree.preferred[node.id];
      const next = preferred && node.children.includes(preferred) ? preferred : node.children[0];
      return next ? select(tree, next) : tree;
    }
    case 'first':
      return select(tree, tree.rootId);
    case 'last': {
      // Follows the current line (preferred continuations) to its end.
      let id = tree.currentId;
      for (;;) {
        const node = tree.nodes[id];
        const pref = tree.preferred[id];
        const next = pref && node.children.includes(pref) ? pref : node.children[0];
        if (!next) break;
        id = next;
      }
      return select(tree, id);
    }
    case 'sibling': {
      const node = tree.nodes[tree.currentId];
      if (!node.parentId) return tree;
      const siblings = tree.nodes[node.parentId].children;
      if (siblings.length < 2) return tree;
      const index = siblings.indexOf(node.id);
      const next = siblings[(index + action.delta + siblings.length) % siblings.length];
      return select(tree, next);
    }
    case 'deleteFrom':
      return deleteFrom(tree, action.id);
    case 'clearVariations':
      return clearVariations(tree);
    case 'returnToMainline': {
      let id: string | null = tree.currentId;
      while (id && !tree.nodes[id].mainline) id = tree.nodes[id].parentId;
      return select(tree, id ?? tree.rootId);
    }
    case 'toggleCollapse': {
      const node = tree.nodes[action.id];
      if (!node) return tree;
      return { ...tree, nodes: { ...tree.nodes, [node.id]: { ...node, collapsed: !node.collapsed } } };
    }
    case 'promote':
      return promote(tree, action.id);
  }
}

function play(tree: AnalysisTree, fromId: string, uci: string): AnalysisTree {
  const parent = tree.nodes[fromId];
  if (!parent) return tree;
  // Reuse an existing child for the same move instead of creating a duplicate branch.
  const existing = parent.children.find((c) => sameMove(tree.nodes[c].uci, uci));
  if (existing) return select(tree, existing);
  if (Object.keys(tree.nodes).length >= MAX_NODES) return tree;
  const move = applyUci(parent.fen, uci);
  if (!move) return tree;
  // In an unlocked tree, the first move from the end of the main line extends it.
  const mainline = !tree.locked && parent.mainline && parent.children.length === 0;
  const next = addChild(tree, parent, move, mainline);
  return { ...next, preferred: { ...next.preferred, [parent.id]: next.currentId } };
}

function sameMove(a: string | null, b: string): boolean {
  if (!a) return false;
  // "e7e8" and "e7e8q" differ only when promotion is involved; compare exactly but normalise case.
  return a.toLowerCase() === b.toLowerCase();
}

/** Selects a node and remembers the path to it, so "forward" from any ancestor retraces this line. */
function select(tree: AnalysisTree, id: string): AnalysisTree {
  const preferred = { ...tree.preferred };
  let node = tree.nodes[id];
  const nodes = { ...tree.nodes };
  let changed = false;
  while (node.parentId) {
    preferred[node.parentId] = node.id;
    const parent = nodes[node.parentId];
    // Expand any collapsed ancestor so the selected move is visible.
    if (parent.collapsed) {
      nodes[parent.id] = { ...parent, collapsed: false };
      changed = true;
    }
    node = parent;
  }
  return { ...tree, currentId: id, preferred, nodes: changed ? nodes : tree.nodes };
}

function deleteFrom(tree: AnalysisTree, id: string): AnalysisTree {
  const node = tree.nodes[id];
  if (!node || !node.parentId) return tree;
  if (tree.locked && node.mainline) return tree; // the game itself can't be deleted
  const nodes = { ...tree.nodes };
  const removed = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    removed.add(cur);
    stack.push(...nodes[cur].children);
    delete nodes[cur];
  }
  const parent = nodes[node.parentId];
  nodes[parent.id] = { ...parent, children: parent.children.filter((c) => c !== id) };
  let result: AnalysisTree = { ...tree, nodes };
  if (!tree.locked) result = remarkMainline(result);
  const preferred = Object.fromEntries(Object.entries(tree.preferred).filter(([k, v]) => !removed.has(k) && !removed.has(v)));
  result = { ...result, preferred };
  return removed.has(tree.currentId) ? select(result, parent.id) : result;
}

function clearVariations(tree: AnalysisTree): AnalysisTree {
  const nodes: Record<string, TreeNode> = {};
  for (const node of Object.values(tree.nodes)) {
    if (node.mainline) nodes[node.id] = { ...node, children: node.children.filter((c) => tree.nodes[c].mainline), collapsed: false };
  }
  let current: string | null = tree.currentId;
  while (current && !tree.nodes[current].mainline) current = tree.nodes[current].parentId;
  const preferred = Object.fromEntries(Object.entries(tree.preferred).filter(([k, v]) => nodes[k] && nodes[v]));
  return { ...tree, nodes, preferred, currentId: current ?? tree.rootId };
}

/** Makes a variation the main continuation of its parent (unlocked trees only). */
function promote(tree: AnalysisTree, id: string): AnalysisTree {
  const node = tree.nodes[id];
  if (tree.locked || !node?.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  const children = [id, ...parent.children.filter((c) => c !== id)];
  return remarkMainline({ ...tree, nodes: { ...tree.nodes, [parent.id]: { ...parent, children } } });
}

/** In an unlocked tree the main line is the chain of first children from the root. */
function remarkMainline(tree: AnalysisTree): AnalysisTree {
  const nodes: Record<string, TreeNode> = {};
  const onMain = new Set<string>();
  let id: string | undefined = tree.rootId;
  while (id) {
    onMain.add(id);
    id = tree.nodes[id].children[0];
  }
  for (const node of Object.values(tree.nodes)) {
    const mainline = onMain.has(node.id);
    nodes[node.id] = node.mainline === mainline ? node : { ...node, mainline };
  }
  return { ...tree, nodes };
}

// ---------- Queries ----------

/** Nodes from the root to `id`, root first. */
export function pathTo(tree: AnalysisTree, id: string): TreeNode[] {
  const path: TreeNode[] = [];
  let node: TreeNode | undefined = tree.nodes[id];
  while (node) {
    path.push(node);
    node = node.parentId ? tree.nodes[node.parentId] : undefined;
  }
  return path.reverse();
}

/** The game's moves (the main line), root excluded. */
export function mainline(tree: AnalysisTree): TreeNode[] {
  const result: TreeNode[] = [];
  let node = tree.nodes[tree.rootId];
  for (;;) {
    const next = node.children.map((c) => tree.nodes[c]).find((c) => c.mainline);
    if (!next) break;
    result.push(next);
    node = next;
  }
  return result;
}

export function hasVariations(tree: AnalysisTree): boolean {
  return Object.values(tree.nodes).some((n) => !n.mainline);
}

export function isTerminal(fen: string): boolean {
  try {
    // Only positions where no move can be played. The fifty-move rule and repetition are claims, so play (and
    // analysis) can continue after them.
    const chess = new Chess(fen);
    return chess.isCheckmate() || chess.isStalemate() || chess.isInsufficientMaterial();
  } catch {
    return true;
  }
}

// ---------- PGN export (with variations) ----------

export function moveToken(node: TreeNode, forceNumber: boolean): string {
  if (node.color === 'w') return `${node.moveNumber}. ${node.san}`;
  return forceNumber ? `${node.moveNumber}... ${node.san}` : `${node.san}`;
}

/**
 * Writes the tree as PGN movetext with RAV: each alternative is printed in parentheses right after the move it
 * replaces. Comments and NAGs are written where they were imported. In a locked tree, lines that start after the
 * game's final move have no move to be an alternative to, so they are left out here and exported separately by
 * {@link continuationPgn}.
 */
export function toMovetext(tree: AnalysisTree): string {
  return movetextFrom(tree, tree.rootId, tree.locked);
}

function movetextFrom(tree: AnalysisTree, startId: string, stopAtGameEnd: boolean): string {
  const out: string[] = [];
  const rootComment = tree.nodes[startId].comment;
  if (startId === tree.rootId && rootComment) out.push(commentToken(rootComment));
  writeFrom(tree, startId, out, true, stopAtGameEnd);
  return out.join(' ');
}

function commentToken(text: string) {
  return `{${text.replace(/}/g, ')')}}`;
}

/** A move with its number, NAGs and comments, as written in PGN. */
function annotated(node: TreeNode, forceNumber: boolean): string {
  const parts: string[] = [];
  if (node.preComment) parts.push(commentToken(node.preComment));
  parts.push(moveToken(node, forceNumber || !!node.preComment));
  for (const nag of node.nags ?? []) parts.push(`$${nag}`);
  if (node.comment) parts.push(commentToken(node.comment));
  return parts.join(' ');
}

function writeFrom(tree: AnalysisTree, startId: string, out: string[], forceNumber: boolean, stopAtGameEnd: boolean) {
  let parent = tree.nodes[startId];
  let force = forceNumber;
  for (;;) {
    const kids = parent.children.map((c) => tree.nodes[c]);
    if (kids.length === 0) return;
    const main = kids[0];
    if (stopAtGameEnd && parent.mainline && !main.mainline) return; // analysis after the final move
    out.push(annotated(main, force));
    // A comment interrupts the move pair, so a following Black move gets its number again.
    force = !!main.comment;
    for (const alt of kids.slice(1)) {
      const sub: string[] = [annotated(alt, true)];
      writeFrom(tree, alt.id, sub, !!alt.comment, false);
      out.push(`(${sub.join(' ')})`);
      force = true;
    }
    parent = main;
  }
}

/** The final position of a locked game when the analysis continues past it; otherwise null. */
export function continuationStart(tree: AnalysisTree): TreeNode | null {
  if (!tree.locked) return null;
  const last = mainline(tree).at(-1);
  return last && last.children.length > 0 ? last : null;
}

/**
 * Analysis played after the final move of a game, as its own PGN starting from the game's final position (SetUp and
 * FEN headers). Writing it into the game's own PGN would make the game look longer than it was.
 */
export function continuationPgn(tree: AnalysisTree, headers: Record<string, string>): string | null {
  const start = continuationStart(tree);
  if (!start) return null;
  return pgnDocument({ ...headers, SetUp: '1', FEN: start.fen }, movetextFrom(tree, start.id, false), '*');
}

export function toPgn(tree: AnalysisTree, headers: Record<string, string>, result = '*'): string {
  const rootFen = tree.nodes[tree.rootId].fen;
  const all: Record<string, string> = { ...headers };
  if (rootFen !== new Chess().fen()) {
    all.SetUp = '1';
    all.FEN = rootFen;
  }
  return pgnDocument(all, toMovetext(tree), result);
}

function pgnDocument(headers: Record<string, string>, movetext: string, result: string): string {
  const all: Record<string, string> = { ...headers, Result: result };
  const head = Object.entries(all)
    .map(([k, v]) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`)
    .join('\n');
  const body = `${movetext} ${result}`.trim();
  return `${head}\n\n${wrap(body, 80)}\n`;
}

function wrap(text: string, width: number): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}
