import { expect, test } from '@playwright/test';
import { clickMove } from './helpers';

test('Stockfish replies with a legal move and stops after the game ends', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Play the computer/ }).click();
  await page.locator('label', { hasText: 'White' }).first().click();
  await page.locator('label', { hasText: '1 · Beginner' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page).toHaveURL(/\/game\//);

  await clickMove(page, 'e2', 'e4');
  // The engine's reply arrives and is accepted by the server.
  await expect(page.locator('button.move-cell')).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByText('White to move')).toBeVisible();

  await page.getByRole('button', { name: 'Resign' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: /Stockfish.*wins/ })).toBeVisible();
  await page.getByRole('button', { name: 'Review game' }).click();
  await page.waitForTimeout(2000);
  await expect(page.locator('button.move-cell')).toHaveCount(2);
});
