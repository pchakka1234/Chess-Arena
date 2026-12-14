import { Chess } from 'chess.js';
import { MAX_NODES, createTree, treeReducer, type AnalysisTree } from './tree';

/** Largest PGN or FEN text accepted from a paste or file. */
export const MAX_IMPORT_CHARS = 200_000;

export class ImportError extends Error {}

/** Validates a FEN with chess.js (which checks kings, side to move, castling and en-passant fields). */
export function validateFen(fen: string): string {
  const trimmed = fen.trim().replace(/\s+/g, ' ');
  if (!trimmed) throw new ImportError('Enter a FEN.');
  if (trimmed.length > 120) throw new ImportError('That FEN is too long.');
  let chess: Chess;
  try {
    chess = new Chess(normaliseCastling(trimmed));
  } catch (e) {
    // chess.js messages already start with "Invalid FEN:", so the prefix is only added when it is missing.
    const detail = (e instanceof Error ? e.message : 'unrecognised position').replace(/^Invalid FEN:\s*/i, '');
    throw new ImportError(`Invalid FEN: ${detail}`);
  }
  // chess.js accepts a position where the side that just moved is in check, which can't arise in a game and makes
  // Stockfish crash, so it is rejected here.
  const [board, turn] = chess.fen().split(' ');
  try {
    if (new Chess(`${board} ${turn === 'w' ? 'b' : 'w'} - - 0 1`).inCheck()) {
      throw new ImportError(`Invalid FEN: the side not to move (${turn === 'w' ? 'Black' : 'White'}) is in check.`);
    }
  } catch (e) {
    if (e instanceof ImportError) throw e;
  }
  return chess.fen();
}

/**
 * Drops castling rights whose king or rook is not on its starting square. chess.js keeps them, which lets a king
 * "castle" without a rook and makes Stockfish crash.
 */
export function normaliseCastling(fen: string): string {
  const fields = fen.split(' ');
  if (fields.length < 3 || fields[2] === '-') return fen;
  const squares = new Map<string, string>();
  fields[0].split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else squares.set('abcdefgh'[file++] + (8 - r), ch);
    }
  });
  const needs: Record<string, [string, string, string, string]> = {
    K: ['e1', 'K', 'h1', 'R'],
    Q: ['e1', 'K', 'a1', 'R'],
    k: ['e8', 'k', 'h8', 'r'],
    q: ['e8', 'k', 'a8', 'r'],
  };
  const kept = [...fields[2]].filter((c) => needs[c] && squares.get(needs[c][0]) === needs[c][1] && squares.get(needs[c][2]) === needs[c][3]);
  fields[2] = kept.length ? kept.join('') : '-';
  return fields.join(' ');
}

export interface ParsedPgn {
  tree: AnalysisTree;
  /** The headers of the imported game only. */
  headers: Record<string, string>;
  /** Index of the imported game and how many games the text holds. */
  gameIndex: number;
  gameCount: number;
}

type Token =
  | { kind: 'header'; key: string; value: string }
  | { kind: 'comment'; text: string }
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'nag'; value: number }
  | { kind: 'result'; text: string }
  | { kind: 'move'; san: string; nags: number[] };

/** Suffix annotations and the NAGs they stand for (PGN standard 10). */
const SUFFIX_NAGS: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  // "%" at the start of a line is the PGN escape mechanism: the rest of the line is ignored.
  text = text.replace(/^%.*$/gm, '');
  const re =
    /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{([^}]*)\}|;([^\n]*)|(\()|(\))|\$(\d+)|(1-0|0-1|1\/2-1\/2|\*)|(\d+\.+)|([^\s(){};[\]]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) tokens.push({ kind: 'header', key: m[1], value: m[2].replace(/\\(.)/g, '$1') });
    else if (m[3] !== undefined) tokens.push({ kind: 'comment', text: m[3].trim().replace(/\s+/g, ' ') });
    else if (m[4] !== undefined) tokens.push({ kind: 'comment', text: m[4].trim() });
    else if (m[5]) tokens.push({ kind: 'open' });
    else if (m[6]) tokens.push({ kind: 'close' });
    else if (m[7]) tokens.push({ kind: 'nag', value: Number(m[7]) });
    else if (m[8]) tokens.push({ kind: 'result', text: m[8] });
    else if (m[9]) continue; // move number
    else if (m[10]) {
      // A move, possibly with its number and suffix annotations attached ("12.Nf3!?").
      const raw = m[10].replace(/^\d+\.+/, '');
      if (raw === 'e.p.' || raw === 'ep') continue; // an en-passant remark after the capture, not a move
      if (raw === '--' || raw === 'Z0') throw new ImportError('Null moves ("--") are not supported.');
      const suffix = raw.match(/[!?]+$/)?.[0] ?? '';
      const san = raw.slice(0, raw.length - suffix.length);
      if (!san) {
        if (SUFFIX_NAGS[suffix]) tokens.push({ kind: 'nag', value: SUFFIX_NAGS[suffix] });
        continue;
      }
      tokens.push({ kind: 'move', san, nags: SUFFIX_NAGS[suffix] ? [SUFFIX_NAGS[suffix]] : [] });
    }
  }
  return tokens;
}

/**
 * Splits a token stream into games. A game ends at its result token (outside variations), or when a header appears
 * after its moves have begun.
 */
function splitGames(tokens: Token[]): Token[][] {
  const games: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;
  let inMoves = false;
  const finish = () => {
    if (current.some((t) => t.kind !== 'comment')) games.push(current);
    current = [];
    depth = 0;
    inMoves = false;
  };
  for (const t of tokens) {
    if (t.kind === 'header' && inMoves) finish();
    current.push(t);
    if (t.kind === 'open') depth++;
    else if (t.kind === 'close') depth--;
    else if (t.kind === 'move') inMoves = true;
    else if (t.kind === 'result' && depth <= 0) finish();
  }
  finish();
  return games;
}

/** How many games a PGN text holds, for offering a choice before importing. */
export function countGames(text: string): number {
  if (text.length > MAX_IMPORT_CHARS) return 0;
  return splitGames(tokenize(text)).length;
}

/**
 * Parses one game of a PGN (the first by default), including nested variations (RAV), comments and NAGs, which are
 * kept on the tree so they survive a later export. Headers come from the same game as the moves. Moves are checked
 * with chess.js; the first illegal move stops the import with an error naming it.
 */
export function parsePgn(text: string, gameIndex = 0): ParsedPgn {
  if (text.length > MAX_IMPORT_CHARS) throw new ImportError('That PGN is too large (limit 200 KB).');
  const games = splitGames(tokenize(text));
  if (games.length === 0) throw new ImportError('No moves found in that PGN.');
  if (gameIndex < 0 || gameIndex >= games.length) throw new ImportError('There is no game with that number in the PGN.');
  const tokens = games[gameIndex];

  const headers: Record<string, string> = {};
  for (const t of tokens) if (t.kind === 'header') headers[t.key] = t.value;

  let startFen: string;
  try {
    startFen = headers.FEN ? validateFen(headers.FEN) : new Chess().fen();
  } catch (e) {
    throw e instanceof ImportError ? e : new ImportError('Invalid FEN header.');
  }
  let tree = createTree(startFen, [], false);
  const stack: { resume: string; branchFrom: string }[] = [];
  let current = tree.rootId;
  let lastParent = tree.rootId; // parent of the last move played, where an opening "(" branches from
  let pendingPre: string | null = null; // a comment waiting for the next move (start of a variation)
  let atLineStart = true;

  const update = (id: string, change: (n: AnalysisTree['nodes'][string]) => Partial<AnalysisTree['nodes'][string]>) => {
    const node = tree.nodes[id];
    tree = { ...tree, nodes: { ...tree.nodes, [id]: { ...node, ...change(node) } } };
  };
  const join = (a: string | undefined, b: string) => (a ? `${a} ${b}` : b);

  for (const t of tokens) {
    switch (t.kind) {
      case 'header':
      case 'result':
        break;
      case 'open':
        stack.push({ resume: current, branchFrom: lastParent });
        current = lastParent;
        atLineStart = true;
        break;
      case 'close': {
        const frame = stack.pop();
        if (!frame) throw new ImportError('Unbalanced parentheses in the PGN.');
        current = frame.resume;
        lastParent = tree.nodes[current].parentId ?? tree.rootId;
        pendingPre = null;
        atLineStart = false;
        break;
      }
      case 'comment':
        if (!t.text) break;
        if (current === tree.rootId && stack.length === 0) update(current, (n) => ({ comment: join(n.comment, t.text) }));
        else if (atLineStart) pendingPre = pendingPre ? `${pendingPre} ${t.text}` : t.text;
        else update(current, (n) => ({ comment: join(n.comment, t.text) }));
        break;
      case 'nag':
        if (!atLineStart && current !== tree.rootId) update(current, (n) => ({ nags: [...(n.nags ?? []), t.value] }));
        break;
      case 'move': {
        const fen = tree.nodes[current].fen;
        let uci: string;
        try {
          const move = new Chess(fen).move(t.san);
          uci = move.from + move.to + (move.promotion ?? '');
        } catch {
          throw new ImportError(`Illegal or unreadable move "${t.san}".`);
        }
        if (Object.keys(tree.nodes).length >= MAX_NODES) throw new ImportError('That PGN has too many moves to analyse.');
        lastParent = current;
        tree = treeReducer({ ...tree, currentId: current }, { type: 'play', uci });
        current = tree.currentId;
        const pre = pendingPre;
        if (t.nags.length || pre) update(current, (n) => ({ nags: t.nags.length ? [...(n.nags ?? []), ...t.nags] : n.nags, preComment: pre ?? n.preComment }));
        pendingPre = null;
        atLineStart = false;
        break;
      }
    }
  }
  if (stack.length) throw new ImportError('Unbalanced parentheses in the PGN.');
  if (Object.keys(tree.nodes).length === 1 && !headers.FEN) throw new ImportError('No moves found in that PGN.');
  return { tree: { ...tree, currentId: tree.rootId, preferred: {} }, headers, gameIndex, gameCount: games.length };
}
