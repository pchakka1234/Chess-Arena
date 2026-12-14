import { expect, type Page } from '@playwright/test';

export const square = (page: Page, sq: string) => page.locator(`[data-testid="board"] [data-square="${sq}"]`);

/** Click-to-move: select the piece, then the destination, then wait for the server to confirm. */
export async function clickMove(page: Page, from: string, to: string) {
  await square(page, from).click();
  await square(page, to).click();
  await expect(page.locator('button.move-cell.pending')).toHaveCount(0);
}

/** Drag-and-drop with intermediate pointer moves, which the board's drag sensor needs to start a drag. */
export async function dragMove(page: Page, from: string, to: string) {
  const a = (await square(page, from).boundingBox())!;
  const b = (await square(page, to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 5, a.y + a.height / 2 + 5, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
}

export async function boardFen(page: Page) {
  return page.getByTestId('board').getAttribute('data-fen');
}

export async function startLocalGame(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Pass and play/ }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page).toHaveURL(/\/game\//);
  await expect(page.getByText('White to move')).toBeVisible();
}

/** Plays moves through the API with this browser's own player token (used to reach a position quickly). */
export async function playViaApi(page: Page, gameId: string, moves: string[]) {
  await page.evaluate(
    async ({ id, ucis }) => {
      const token = localStorage.getItem('chess-arena.player-token')!;
      let game: { ply: number; version: number } = await (await fetch(`/api/games/${id}`, { headers: { 'X-Player-Token': token } })).json();
      for (const uci of ucis) {
        const res = await fetch(`/api/games/${id}/moves`, {
          method: 'POST',
          headers: { 'X-Player-Token': token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ uci, expectedPly: game.ply, expectedVersion: game.version }),
        });
        game = await res.json();
      }
    },
    { id: gameId, ucis: moves },
  );
}

export function gameIdFrom(page: Page) {
  return page.url().split('/game/')[1];
}
