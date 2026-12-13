import { expect, test } from '@playwright/test';
import { clickMove, startLocalGame } from './helpers';

test('game page fits a phone screen without horizontal scrolling', async ({ page }) => {
  await startLocalGame(page);
  await clickMove(page, 'e2', 'e4');
  await expect(page.locator('button.move-cell')).toHaveCount(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const board = await page.getByTestId('board').boundingBox();
  const viewport = page.viewportSize()!;
  expect(board!.width).toBeGreaterThan(viewport.width * 0.85);
  await page.screenshot({ path: 'test-results/mobile-game.png' });
});

test('home page fits a phone screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Play the computer/ }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
