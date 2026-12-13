import { expect, test } from '@playwright/test';
import { boardFen, clickMove, dragMove, gameIdFrom, playViaApi, startLocalGame } from './helpers';

test('plays a local game to checkmate, survives a refresh and supports move review', async ({ page }) => {
  await startLocalGame(page);

  await clickMove(page, 'f2', 'f3');
  await expect(page.locator('button.move-cell', { hasText: 'f3' })).toBeVisible();
  // Drag and drop works as well as click-to-move.
  await dragMove(page, 'e7', 'e5');
  await expect(page.locator('button.move-cell', { hasText: 'e5' })).toBeVisible();

  // Selecting a piece shows its legal moves; an illegal destination is ignored.
  await clickMove(page, 'g2', 'g5');
  await expect(page.locator('button.move-cell')).toHaveCount(2);
  await clickMove(page, 'g2', 'g4');
  await clickMove(page, 'd8', 'h4');

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Black wins' })).toBeVisible();
  await expect(dialog.getByText('By checkmate')).toBeVisible();
  await expect(page.locator('button.move-cell', { hasText: 'Qh4#' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Review game' }).click();

  // The finished game is read-only.
  const finalFen = await boardFen(page);
  await clickMove(page, 'a2', 'a3');
  expect(await boardFen(page)).toBe(finalFen);

  // Refreshing restores the game from the server.
  await page.reload();
  await expect(page.getByText('Black wins by checkmate')).toBeVisible();
  await expect(page.locator('button.move-cell')).toHaveCount(4);

  // Keyboard review steps through history without changing the game.
  await page.keyboard.press('Home');
  expect(await boardFen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('button.move-cell.active')).toHaveText('f3');
  await page.keyboard.press('End');
  expect(await boardFen(page)).toBe(finalFen);
});

test('promotes through the piece picker and records underpromotion', async ({ page }) => {
  await startLocalGame(page);
  const id = gameIdFrom(page);
  // 1.e4 d5 2.exd5 c6 3.dxc6 Nf6 4.cxb7 Nbd7 — White's pawn on b7 can capture on a8 and promote.
  await playViaApi(page, id, ['e2e4', 'd7d5', 'e4d5', 'c7c6', 'd5c6', 'g8f6', 'c6b7', 'b8d7']);
  await page.reload();

  await clickMove(page, 'b7', 'a8');
  const picker = page.getByRole('dialog', { name: 'Choose a promotion piece' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: 'Knight' }).click();
  await expect(page.locator('button.move-cell', { hasText: 'bxa8=N' })).toBeVisible();
  await expect.poll(() => boardFen(page)).toContain('N1bqkb1r/');
});

test('undo restores the previous position', async ({ page }) => {
  await startLocalGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('button.move-cell')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('No moves yet')).toBeVisible();
  expect(await boardFen(page)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
});

test('local draw offer must be accepted by the other side', async ({ page }) => {
  await startLocalGame(page);
  await page.getByRole('button', { name: 'Offer draw' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Offer draw' }).click();
  await expect(page.locator('.offer-banner')).toContainText('White offers a draw');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Draw' })).toBeVisible();
});
