import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { parsePgn } from '../../analysis/pgn';
import { treeReducer, type AnalysisTree, type TreeAction } from '../../analysis/tree';
import { MoveTree } from './MoveTree';

function Harness({ initial }: { initial: AnalysisTree }) {
  const [tree, setTree] = useState(initial);
  return <MoveTree tree={tree} dispatch={(a: TreeAction) => setTree((t) => treeReducer(t, a))} />;
}

describe('MoveTree', () => {
  const tree = () => parsePgn('1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 *').tree;

  it('shows the main line as rows and variations nested under the move they replace', () => {
    const { container } = render(<Harness initial={tree()} />);
    expect([...container.querySelectorAll('button.move-cell')].map((b) => b.textContent)).toEqual(['e4', 'e5', 'Nf3']);
    const nested = container.querySelector('.tree-variations .tree-variations');
    expect(nested?.textContent).toContain('c3');
    expect(screen.getByRole('button', { name: /1…c5/ })).toBeInTheDocument();
  });

  it('selects a move on click and deletes a variation', () => {
    const { container } = render(<Harness initial={tree()} />);
    fireEvent.click(screen.getByRole('button', { name: /2\.c3/ }));
    expect(container.querySelector('.tree-move.active')?.textContent).toContain('c3');
    const deletes = screen.getAllByRole('button', { name: 'Delete variation' });
    fireEvent.click(deletes[deletes.length - 1]);
    expect(container.textContent).not.toContain('c3');
    expect(container.textContent).toContain('c5');
  });

  it('collapses a variation and expands it again', () => {
    const { container } = render(<Harness initial={tree()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Collapse variation' })[0]);
    expect(container.textContent).not.toContain('Nf3d6');
    expect(container.textContent).not.toContain('d6');
    fireEvent.click(screen.getByRole('button', { name: 'Expand variation' }));
    expect(container.textContent).toContain('d6');
  });
});
