import { useCallback, useEffect, useMemo, useState } from 'react';
import { materialFromHistory } from '../lib/chess';
import { useOpening } from './openings';
import { pathTo, treeReducer, type AnalysisTree, type TreeAction } from './tree';

/**
 * Holds an analysis tree for a given base (e.g. a finished game). When the key changes (another game, or the game
 * gained moves), the tree starts again from the new base; otherwise every action applies to the current tree.
 * Derived state is not stored in an effect, so the board never shows a tree from a previous game.
 */
export function useTree(key: string, base: () => AnalysisTree) {
  const [state, setState] = useState<{ key: string; tree: AnalysisTree } | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initial = useMemo(() => base(), [key]);
  const tree = state && state.key === key ? state.tree : initial;
  const dispatch = useCallback(
    (action: TreeAction) =>
      setState((s) => ({ key, tree: treeReducer(s && s.key === key ? s.tree : initial, action) })),
    [key, initial],
  );
  return [tree, dispatch] as const;
}

/** Everything the board and panels need about the selected node. */
export function useTreeView(tree: AnalysisTree) {
  const current = tree.nodes[tree.currentId];
  const path = useMemo(() => pathTo(tree, tree.currentId), [tree]);
  const fens = useMemo(() => path.map((n) => n.fen), [path]);
  const material = useMemo(
    () => materialFromHistory(path[0].fen, path.slice(1).map((n) => n.uci!)),
    [path],
  );
  const opening = useOpening(fens);
  const lastMove = current.uci ? { from: current.uci.slice(0, 2), to: current.uci.slice(2, 4) } : null;
  const inCheck = !!current.san && /[+#]$/.test(current.san);
  const sideToMove = current.fen.split(' ')[1] === 'w' ? ('WHITE' as const) : ('BLACK' as const);
  return { current, path, fens, material, opening, lastMove, checkColor: inCheck ? sideToMove : null, sideToMove };
}

/**
 * Keyboard navigation for the tree: ← parent, → continue along the remembered line, ↑/↓ switch between alternative
 * moves at this point, Home/End jump to the start or the end of the current line. Ignored while typing or in a dialog.
 */
export function useTreeKeyboard(dispatch: (a: TreeAction) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, dialog[open], [role="dialog"]')) return;
      const action: TreeAction | null =
        e.key === 'ArrowLeft'
          ? { type: 'back' }
          : e.key === 'ArrowRight'
            ? { type: 'forward' }
            : e.key === 'ArrowUp'
              ? { type: 'sibling', delta: -1 }
              : e.key === 'ArrowDown'
                ? { type: 'sibling', delta: 1 }
                : e.key === 'Home'
                  ? { type: 'first' }
                  : e.key === 'End'
                    ? { type: 'last' }
                    : null;
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, enabled]);
}
