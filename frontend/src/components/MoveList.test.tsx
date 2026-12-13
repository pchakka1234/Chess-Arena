import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MoveView } from '../api/types';
import { MoveList } from './MoveList';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const move = (ply: number, san: string): MoveView => ({
  ply,
  color: ply % 2 ? 'WHITE' : 'BLACK',
  san,
  uci: '',
  fen: START,
  whiteTimeMs: null,
  blackTimeMs: null,
});

describe('MoveList', () => {
  it('groups moves into numbered rows and highlights the shown move', () => {
    render(<MoveList moves={[move(1, 'e4'), move(2, 'e5'), move(3, 'Nf3')]} shownPly={2} pendingSan={null} initialFen={START} onSelect={() => {}} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('1.e4e5');
    expect(screen.getByRole('button', { name: 'e5' })).toHaveAttribute('aria-current', 'step');
  });

  it('lets the user jump to a move and shows an unconfirmed move as pending', async () => {
    const onSelect = vi.fn();
    render(<MoveList moves={[move(1, 'e4')]} shownPly={1} pendingSan="e5" initialFen={START} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button', { name: 'e4' }));
    expect(onSelect).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'e5' })).toBeDisabled();
  });

  it('shows an empty state before the first move', () => {
    render(<MoveList moves={[]} shownPly={0} pendingSan={null} initialFen={START} onSelect={() => {}} />);
    expect(screen.getByText(/No moves yet/)).toBeInTheDocument();
  });
});
