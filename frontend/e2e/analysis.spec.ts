import { expect, test } from '@playwright/test';
import { boardFen, clickMove, gameIdFrom, playViaApi, square, startLocalGame } from './helpers';

test('post-game analysis branches locally without touching the saved game', async ({ page }) => {
  await startLocalGame(page);
  const id = gameIdFrom(page);
  await playViaApi(page, id, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await page.reload();
  await expect(page.getByText('Black wins by checkmate')).toBeVisible();

  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) writes.push(r.url());
  });

  // Go back to after 1...e5 and try 2. d4 instead of 2. g4, then a nested alternative for Black.
  await page.locator('button.move-cell', { hasText: 'e5' }).click();
  await clickMove(page, 'd2', 'd4');
  await expect(page.locator('.tree-move.active')).toHaveText(/d4/);
  await clickMove(page, 'e5', 'd4');
  await page.keyboard.press('ArrowLeft');
  await clickMove(page, 'b8', 'c6');
  await expect(page.locator('.tree-variations .tree-variations .tree-move', { hasText: 'Nc6' })).toBeVisible();

  // Replaying an existing move reuses the node instead of duplicating it.
  await page.keyboard.press('ArrowLeft');
  await clickMove(page, 'e5', 'd4');
  await expect(page.locator('.tree-move', { hasText: 'exd4' })).toHaveCount(1);

  // Arrow keys: left to the parent, right back along the same line.
  await page.keyboard.press('ArrowLeft');
  expect(await boardFen(page)).toContain('4p3/3P4/5P2');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.tree-move.active')).toHaveText(/exd4/);

  await page.getByRole('button', { name: 'Return to main line' }).click();
  await expect(page.locator('button.move-cell.active')).toHaveText('e5');
  expect(writes).toEqual([]);

  // Clearing asks first, then removes only the analysis.
  await page.getByRole('button', { name: 'Clear variations' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Clear variations' }).click();
  await expect(page.locator('.tree-move')).toHaveCount(0);
  await expect(page.locator('button.move-cell')).toHaveCount(4);

  // The saved game is unchanged.
  await page.reload();
  await expect(page.locator('button.move-cell')).toHaveCount(4);
  await expect(page.getByText('Black wins by checkmate')).toBeVisible();
  await expect(square(page, 'h4')).toBeVisible();
});

test('standalone analysis imports PGN with variations and validates FEN', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Import' }).click();
  await page.getByLabel('FEN to load').fill('8/8/8/8/8/8/8/8 w - - 0 1');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid FEN');

  await page.getByLabel('PGN to load').fill('1. e4 e5 (1... c5 2. Nf3 (2. c3)) 2. Nf3 Nc6 3. Bb5 *');
  await page.getByRole('button', { name: 'Load PGN' }).click();
  await expect(page.locator('button.move-cell')).toHaveCount(5);
  await expect(page.locator('.tree-move', { hasText: 'c3' })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.locator('.opening-line')).toContainText('Ruy Lopez');

  // Moves for both colours, from any position.
  await page.locator('.tree-move', { hasText: 'c5' }).click();
  await clickMove(page, 'b1', 'c3');
  await expect(page.locator('.tree-move.active')).toHaveText(/Nc3/);
  await expect(page.locator('.opening-line')).toContainText('Sicilian');
});
