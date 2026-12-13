import { expect, test } from '@playwright/test';
import { boardFen, clickMove, square } from './helpers';

test('two browsers play in a private room with live sync and colour permissions', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  await host.goto('/');
  await host.getByRole('button', { name: /Play a friend online/ }).click();
  await host.getByLabel('Your name').fill('Host');
  await host.locator('label', { hasText: 'White' }).first().click();
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(host).toHaveURL(/\/game\//);
  const code = (await host.locator('.room-code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);

  // An invalid code is reported clearly.
  await guest.goto('/join/NOPE99');
  await expect(guest.getByText('There is no room with that code.')).toBeVisible();

  await guest.goto(`/join/${code}`);
  await guest.getByLabel('Your name').fill('Guest');
  await guest.getByRole('button', { name: 'Join game' }).click();
  await expect(guest.getByText("Opponent's move")).toBeVisible();
  await expect(host.getByText('Your move')).toBeVisible();

  // The guest (Black) cannot move White's pieces.
  await clickMove(guest, 'e2', 'e4');
  expect(await boardFen(guest)).toContain(' w ');

  await clickMove(host, 'e2', 'e4');
  await expect(guest.locator('button.move-cell', { hasText: 'e4' })).toBeVisible();
  await clickMove(guest, 'e7', 'e5');
  await expect(host.locator('button.move-cell', { hasText: 'e5' })).toBeVisible();

  // Refreshing reconnects and restores the game and seat.
  await guest.reload();
  await expect(guest.locator('button.move-cell')).toHaveCount(2);
  await expect(guest.getByText("Opponent's move")).toBeVisible();

  // A third browser cannot take a seat.
  const third = await (await browser.newContext()).newPage();
  await third.goto(`/join/${code}`);
  await expect(third.getByText('This room is full')).toBeVisible();

  await guest.getByRole('button', { name: 'Resign' }).click();
  await guest.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await expect(host.getByRole('dialog').getByRole('heading', { name: 'Host wins' })).toBeVisible();
  await expect(square(host, 'e4')).toBeVisible();
});
