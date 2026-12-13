import { Fragment, useEffect, useRef, type Dispatch, type ReactNode } from 'react';
import type { AnalysisTree, TreeAction, TreeNode } from '../../analysis/tree';
import { QUALITY_LABEL, QUALITY_SYMBOL, type MoveReview } from '../../analysis/review';

interface MoveTreeProps {
  tree: AnalysisTree;
  dispatch: Dispatch<TreeAction>;
  /** Classifications for main-line moves, by node id. */
  reviews?: Record<string, MoveReview>;
}

/**
 * The move list as a tree. The main line is laid out in numbered rows like a score sheet; alternatives appear right
 * after the move they replace, indented and in lighter text, and can nest to any depth. Each variation can be
 * collapsed or deleted.
 */
export function MoveTree({ tree, dispatch, reviews = {} }: MoveTreeProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [tree.currentId]);

  const root = tree.nodes[tree.rootId];
  if (root.children.length === 0) {
    return <p className="empty-moves">No moves yet. Make a move on the board to start.</p>;
  }

  const moveButton = (node: TreeNode, opts: { main: boolean; number?: string }) => {
    const active = node.id === tree.currentId;
    const review = reviews[node.id];
    return (
      <button
        key={node.id}
        ref={active ? activeRef : undefined}
        className={`${opts.main ? 'move-cell' : 'tree-move'}${active ? ' active' : ''}`}
        onClick={() => dispatch({ type: 'goto', id: node.id })}
        aria-current={active ? 'step' : undefined}
        data-node={node.id}
      >
        {opts.number && <span className="tree-num">{opts.number}</span>}
        {node.san}
        {review && review.quality !== 'best' && review.quality !== 'good' && (
          <span className={`q q-${review.quality}`} title={QUALITY_LABEL[review.quality]}>
            {QUALITY_SYMBOL[review.quality]}
          </span>
        )}
      </button>
    );
  };

  /** Renders a variation starting at `start`, following first children, with nested alternatives indented. */
  const variation = (start: TreeNode): ReactNode => {
    const number = (n: TreeNode, force: boolean) =>
      n.color === 'w' ? `${n.moveNumber}.` : force ? `${n.moveNumber}…` : undefined;
    const items: ReactNode[] = [moveButton(start, { main: false, number: number(start, true) })];
    if (start.collapsed) {
      items.push(
        <button key="more" className="tree-tool" onClick={() => dispatch({ type: 'toggleCollapse', id: start.id })} aria-label="Expand variation">
          …
        </button>,
      );
    } else {
      let node = start;
      let force = false;
      for (;;) {
        const kids = node.children.map((c) => tree.nodes[c]);
        if (kids.length === 0) break;
        const next = kids[0];
        items.push(moveButton(next, { main: false, number: number(next, force) }));
        force = false;
        if (kids.length > 1) {
          items.push(<Variations key={`v-${next.id}`} nodes={kids.slice(1)} render={variation} />);
          force = true;
        }
        node = next;
      }
    }
    return (
      <div className="tree-line" key={start.id}>
        {items[0]}
        <span className="tree-line-tools">
          {!start.collapsed && start.children.length > 0 && (
            <button className="tree-tool" onClick={() => dispatch({ type: 'toggleCollapse', id: start.id })} aria-label="Collapse variation" title="Collapse">
              −
            </button>
          )}
          {!tree.locked && (
            <button className="tree-tool" onClick={() => dispatch({ type: 'promote', id: start.id })} aria-label="Promote variation" title="Make main line">
              ↑
            </button>
          )}
          <button className="tree-tool" onClick={() => dispatch({ type: 'deleteFrom', id: start.id })} aria-label="Delete variation" title="Delete variation">
            ✕
          </button>
        </span>
        {items.slice(1)}
      </div>
    );
  };

  // Main line as numbered rows. A row is cut short when the white move has alternatives, so they can be shown
  // directly after it, and the black move continues on a "N…" row.
  const rows: ReactNode[] = [];
  let parent: TreeNode = root;
  let pendingWhite: TreeNode | null = null;
  let rowNumber = 0;
  const flushRow = (white: TreeNode | null, black: TreeNode | null, number: number, key: string) => {
    rows.push(
      <div className="tree-mainrow" key={key}>
        <span className="move-number">{number}.</span>
        {white ? moveButton(white, { main: true }) : <span className="move-cell empty">…</span>}
        {black ? moveButton(black, { main: true }) : <span />}
      </div>,
    );
  };
  for (;;) {
    const kids: TreeNode[] = parent.children.map((c) => tree.nodes[c]);
    const main = kids.find((k) => k.mainline);
    const alternatives = kids.filter((k) => k !== main);
    if (!main) {
      if (pendingWhite) flushRow(pendingWhite, null, rowNumber, `r-${pendingWhite.id}`);
      if (alternatives.length) rows.push(<Variations key={`v-end`} nodes={alternatives} render={variation} />);
      break;
    }
    if (main.color === 'w') {
      if (alternatives.length) {
        flushRow(main, null, main.moveNumber, `r-${main.id}`);
        rows.push(<Variations key={`v-${main.id}`} nodes={alternatives} render={variation} />);
      } else {
        pendingWhite = main;
        rowNumber = main.moveNumber;
      }
    } else {
      const white = pendingWhite;
      flushRow(white, main, main.moveNumber, `r-${main.id}`);
      pendingWhite = null;
      if (alternatives.length) rows.push(<Variations key={`v-${main.id}`} nodes={alternatives} render={variation} />);
    }
    parent = main;
  }

  return (
    <div className="tree" role="list" aria-label="Moves">
      {rows.map((r, i) => (
        <Fragment key={i}>{r}</Fragment>
      ))}
    </div>
  );
}

function Variations({ nodes, render }: { nodes: TreeNode[]; render: (n: TreeNode) => ReactNode }) {
  return <div className="tree-variations">{nodes.map((n) => render(n))}</div>;
}
