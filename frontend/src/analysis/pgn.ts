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
  try {
    return new Chess(trimmed).fen();
  } catch (e) {
    throw new ImportError(`Invalid FEN: ${e instanceof Error ? e.message : 'unrecognised position'}`);
  }
}

export interface ParsedPgn {
  tree: AnalysisTree;
  headers: Record<string, string>;
}

/**
 * Parses PGN including nested variations (RAV), comments, NAGs and move numbers. Only the first game in the text is
 * read. Moves are checked with chess.js; the first illegal move stops the import with an error naming it.
 */
export function parsePgn(text: string): ParsedPgn {
  if (text.length > MAX_IMPORT_CHARS) throw new ImportError('That PGN is too large (limit 200 KB).');
  const headers: Record<string, string> = {};
  const headerRe = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = headerRe.exec(text))) headers[m[1]] = m[2].replace(/\\(.)/g, '$1');

  const movetext = text
    .replace(/^\s*\[.*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ');
  const tokens = movetext.match(/\(|\)|[^\s()]+/g) ?? [];

  let startFen: string;
  try {
    startFen = headers.FEN ? validateFen(headers.FEN) : new Chess().fen();
  } catch (e) {
    throw e instanceof ImportError ? e : new ImportError('Invalid FEN header.');
  }
  let tree = createTree(startFen, [], false);
  // Stack of "where to return after the variation closes" and "where the variation starts".
  const stack: { resume: string; branchFrom: string }[] = [];
  let current = tree.rootId;
  let lastParent = tree.rootId; // parent of the last move played, where an opening "(" branches from

  for (const token of tokens) {
    if (token === '(') {
      stack.push({ resume: current, branchFrom: lastParent });
      current = lastParent;
      continue;
    }
    if (token === ')') {
      const frame = stack.pop();
      if (!frame) throw new ImportError('Unbalanced parentheses in the PGN.');
      current = frame.resume;
      lastParent = tree.nodes[current].parentId ?? tree.rootId;
      continue;
    }
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) break;
    if (/^\$\d+$/.test(token) || /^[!?]+$/.test(token)) continue;
    const san = token.replace(/^\d+\.+/, '').replace(/[!?]+$/, '');
    if (!san || /^\d+\.*$/.test(token)) continue;
    const fen = tree.nodes[current].fen;
    let uci: string;
    try {
      const move = new Chess(fen).move(san);
      uci = move.from + move.to + (move.promotion ?? '');
    } catch {
      throw new ImportError(`Illegal or unreadable move "${san}".`);
    }
    if (Object.keys(tree.nodes).length >= MAX_NODES) throw new ImportError('That PGN has too many moves to analyse.');
    lastParent = current;
    tree = treeReducer({ ...tree, currentId: current }, { type: 'play', uci });
    current = tree.currentId;
  }
  if (stack.length) throw new ImportError('Unbalanced parentheses in the PGN.');
  if (Object.keys(tree.nodes).length === 1 && !headers.FEN) throw new ImportError('No moves found in that PGN.');
  return { tree: { ...tree, currentId: tree.rootId, preferred: {} }, headers };
}
