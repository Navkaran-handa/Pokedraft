/**
 * UI regression checklist (CLAUDE.md), in a real browser.
 * Engine-level items (5, 7, 9, 11, 13) are covered in depth by the unit tests;
 * here we check the screens and interactions.
 */
import { expect, test, type Page } from '@playwright/test';

/** Start a fresh draft from the setup screen. Sprites are blocked to keep tests fast and offline. */
async function start(page: Page, opts: { count?: number; names?: string[] } = {}) {
  await page.route('https://raw.githubusercontent.com/**', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Who's playing?" })).toBeVisible();
  if (opts.count) await page.getByRole('group', { name: 'Number of players' }).getByRole('button', { name: String(opts.count), exact: true }).click();
  for (const [i, n] of (opts.names ?? []).entries()) await page.getByLabel(`Player ${i + 1} name`).fill(n);
  await page.getByRole('button', { name: 'Start draft' }).click();
  await expect(page.getByRole('heading', { name: 'Table' })).toBeVisible();
}

const zone = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const cards = (page: Page, name: string) => zone(page, name).locator('[data-card]');
const viewerButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Viewing as' }).getByRole('button', { name, exact: true });

async function switchViewer(page: Page, name: string) {
  await viewerButton(page, name).dblclick();
  await expect(viewerButton(page, name)).toHaveAttribute('aria-pressed', 'true');
}

async function roll(page: Page, opts: { vis?: string } = {}) {
  if (opts.vis) await page.getByLabel('Visible to').selectOption(opts.vis);
  await page.getByRole('button', { name: 'Roll', exact: true }).click();
}

test('setup: 2–8 players, names typed before changing the count are kept (regression 12)', async ({ page }) => {
  await page.goto('/');
  const counts = page.getByRole('group', { name: 'Number of players' }).getByRole('button');
  await expect(counts).toHaveText(['2', '3', '4', '5', '6', '7', '8']);
  await page.getByLabel('Player 1 name').fill('Ash');
  await page.getByLabel('Player 2 name').fill('Misty');
  await page.getByLabel('Player 3 name').fill('Brock');
  await counts.getByText('2', { exact: true }).click();
  await expect(page.getByLabel('Player 3 name')).toHaveCount(0);
  await counts.getByText('5', { exact: true }).click();
  await expect(page.getByLabel('Player 1 name')).toHaveValue('Ash');
  await expect(page.getByLabel('Player 3 name')).toHaveValue('Brock');
  await expect(page.getByLabel('Player 5 name')).toHaveValue('');
  await page.getByRole('button', { name: 'Start draft' }).click();
  for (const n of ['Ash', 'Misty', 'Brock', 'Player 4', 'Player 5']) await expect(viewerButton(page, n)).toBeVisible();
});

test('generation chips read "Gen 1"…"Gen 9" with All/None (regression 2)', async ({ page }) => {
  await start(page);
  const gens = page.getByRole('group', { name: 'Generations' }).getByRole('button');
  await expect(gens).toHaveText(['Gen 1', 'Gen 2', 'Gen 3', 'Gen 4', 'Gen 5', 'Gen 6', 'Gen 7', 'Gen 8', 'Gen 9']);
  const genRow = page.locator('.sub', { hasText: 'Generations' });
  await genRow.getByRole('button', { name: 'None' }).click();
  await expect(page.getByText('0 mons match')).toBeVisible();
  await genRow.getByRole('button', { name: 'All' }).click();
  for (const b of await gens.all()) await expect(b).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/^[1-9]\d* mons match$/)).toBeVisible();
});

test('switching viewers takes a double-click; a single click only shows a hint (regression 3, revised)', async ({ page }) => {
  await start(page);
  await viewerButton(page, 'Player 2').click();
  await expect(page.getByText('Double-click Player 2 to switch')).toBeVisible();
  await page.waitForTimeout(500); // well past double-click timing
  await viewerButton(page, 'Player 2').click();
  await expect(viewerButton(page, 'Host')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await viewerButton(page, 'Player 2').dblclick();
  await expect(viewerButton(page, 'Player 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Keyboard: Enter switches directly.
  await viewerButton(page, 'Host').focus();
  await page.keyboard.press('Enter');
  await expect(viewerButton(page, 'Host')).toHaveAttribute('aria-pressed', 'true');
});

test('every card shows its position, including face-down cards (regression 4)', async ({ page }) => {
  await start(page);
  await roll(page, { vis: 'faceDown' });
  await expect(cards(page, 'Table').locator('.pos')).toHaveText(['1', '2', '3']);
  await switchViewer(page, 'Player 1');
  await expect(cards(page, 'Table')).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(cards(page, 'Table').nth(i)).toHaveAccessibleName(`Position ${i + 1}: hidden card`);
  await expect(cards(page, 'Table').locator('.pos')).toHaveText(['1', '2', '3']);
});

test('double-click takes for the current picker; the first click does not move the layout (regression 6)', async ({ page }) => {
  await start(page);
  await page.getByLabel('Drafting now').selectOption('p2');
  await roll(page);
  const card = cards(page, 'Table').nth(1);
  await card.hover();
  await page.waitForTimeout(300); // let the hover lift finish before measuring
  const all = page.locator('[data-card]');
  const before = await all.evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect())));
  await card.click();
  await expect(page.getByRole('region', { name: 'Card actions' })).toBeVisible();
  const after = await all.evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect())));
  expect(after).toEqual(before);
  await card.dblclick();
  await expect(cards(page, "Player 2's team")).toHaveCount(1);
  await expect(zone(page, 'Table').getByText('Empty')).toBeVisible();
});

test('Clear is one button per zone, not on Teams, and never touches a team (regressions 1 and 7)', async ({ page }) => {
  await start(page);
  await page.getByText('Rules', { exact: true }).click();
  await page.getByLabel('After a pick, the rest of the table').selectOption('stay');
  await roll(page);
  await cards(page, 'Table').first().dblclick();
  await expect(cards(page, "Player 1's team")).toHaveCount(1);
  await expect(zone(page, "Player 1's team").getByRole('button', { name: 'Clear' })).toHaveCount(0);
  await zone(page, 'Table').getByRole('button', { name: 'Clear' }).click();
  await expect(cards(page, 'Table')).toHaveCount(0);
  await expect(cards(page, "Player 1's team")).toHaveCount(1);
  await expect(page.getByText('Discard (2)')).toBeVisible();
  // A new deal clears the table into Discard, never the team.
  await roll(page);
  await roll(page);
  await expect(cards(page, "Player 1's team")).toHaveCount(1);
  await expect(page.getByText('Discard (5)')).toBeVisible();
});

test('two truths and a lie: the picker sees the cover, Host and coverer see the truth (regression 8)', async ({ page }) => {
  await start(page);
  await page.getByLabel('Drafting now').selectOption('p2');
  const preset = page.locator('.preset', { hasText: 'Two truths' });
  await preset.getByRole('button', { name: 'Deal', exact: true }).click();

  // The liar (Player 3) covers card 2 with Poochyena.
  await switchViewer(page, 'Player 3');
  const card2 = cards(page, 'Table').nth(1);
  const real = (await card2.getAttribute('aria-label'))!.replace(/^Position 2: /, '').replace(/, (male|female)$/, '');
  await card2.click();
  await page.getByRole('button', { name: 'Cover…' }).click();
  await page.getByLabel('Cover with Pokémon').fill('Poochyena');
  await page.getByRole('button', { name: 'Cover with this' }).click();
  await expect(card2).toContainText(`Covered with Poochyena by Player 3`);
  await expect(card2).toContainText(real);
  await preset.getByRole('button', { name: 'Show to picker' }).click();

  // The picker sees Poochyena, with no hint it's a cover, and no Unmask button.
  await switchViewer(page, 'Player 2');
  await expect(card2).toHaveAccessibleName(/^Position 2: Poochyena/);
  await expect(zone(page, 'Table')).not.toContainText('Covered with');
  await card2.click();
  await expect(page.getByRole('button', { name: 'Cover…' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Unmask/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();

  // Host sees the real mon with the badge; only Unmask removes the cover.
  await switchViewer(page, 'Host');
  await expect(card2).toContainText(real);
  await expect(card2).toContainText('Covered with Poochyena by Player 3');
  await card2.click();
  await page.getByRole('button', { name: 'Show to everyone' }).click();
  await expect(card2).toContainText('Covered with Poochyena by Player 3');
  await page.getByRole('button', { name: 'Unmask (remove cover)' }).click();
  await switchViewer(page, 'Player 2');
  await expect(card2).toHaveAccessibleName(new RegExp(`^Position 2: ${real.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
});

test('Reset/New draft confirm buttons return to their label (regression 10)', async ({ page }) => {
  await start(page);
  const reset = page.getByRole('button', { name: /Reset whole draft|Tap again/ }).first();
  const fresh = page.getByRole('button', { name: /New draft, new seed|Tap again/ }).last();
  // Tapping the other button resets the first.
  await reset.click();
  await expect(reset).toHaveText('Tap again to confirm');
  await fresh.click();
  await expect(reset).toHaveText('Reset whole draft');
  await expect(fresh).toHaveText('Tap again to confirm');
  // Timeout.
  await expect(fresh).toHaveText('New draft, new seed', { timeout: 4000 });
  // Confirming opens setup and the label is back to normal.
  const seed = await page.locator('.seed').textContent();
  await reset.click();
  await reset.click();
  await expect(page.getByRole('heading', { name: "Who's playing?" })).toBeVisible();
  await page.getByRole('button', { name: 'Start draft' }).click();
  await expect(reset).toHaveText('Reset whole draft');
  await expect(page.locator('.seed')).toHaveText(seed!);
  await fresh.click();
  await fresh.click();
  await page.getByRole('button', { name: 'Start draft' }).click();
  await expect(fresh).toHaveText('New draft, new seed');
  await expect(page.locator('.seed')).not.toHaveText(seed!);
});

test('rule changes are logged, and "Rerun with current rules" previews before keeping (regression 13)', async ({ page }) => {
  await start(page);
  await roll(page);
  await cards(page, 'Table').first().dblclick();
  await page.getByText('Rules', { exact: true }).click();
  await page.getByLabel('After a pick, the rest of the table').selectOption('stay');
  await expect(page.locator('.log li.rule')).toHaveText(/Rule: leftovers → stay/);
  await expect(page.getByText('Discard (2)')).toBeVisible();
  await page.getByRole('button', { name: 'Rerun with current rules' }).click();
  await expect(page.getByRole('status')).toContainText('Rerun preview');
  // Under "stay" from the start, the first pick's leftovers stay on the table.
  await expect(cards(page, 'Table')).toHaveCount(2);
  await page.getByRole('button', { name: 'Back to the real draft' }).click();
  await expect(cards(page, 'Table')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rerun with current rules' }).click();
  await page.getByRole('button', { name: 'Keep this version' }).click();
  await expect(page.locator('.log li').first()).toContainText('Rule:');
  await expect(cards(page, 'Table')).toHaveCount(2);
});

test('"Is it in the pool?" explains exclusions (regression 11)', async ({ page }) => {
  await start(page);
  await page.getByLabel('Is it in the pool?').fill('Kyogre-Primal');
  await expect(page.getByText('Kyogre-Primal is in the pool')).toBeVisible();
  await page.getByLabel('Include Mega and Primal forms').uncheck();
  await page.getByText('Special Pokémon').click();
  await page.getByLabel('Legendary', { exact: true }).uncheck();
  await expect(page.getByText('Kyogre-Primal is out of the pool')).toBeVisible();
  await expect(page.locator('.why-out li')).toHaveText([
    'Forms: "Include Mega and Primal forms" is off',
    'Special Pokémon: Legendary is unchecked',
  ]);
});

test('sprites animate even with reduced motion on, and can be switched to stills', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // A tiny valid GIF stands in for every sprite.
  const gif = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
  await page.route('https://raw.githubusercontent.com/**', (r) => r.fulfill({ contentType: 'image/gif', body: gif }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Start draft' }).click();
  await roll(page);
  await expect(zone(page, 'Table').locator('.sprite img')).toHaveCount(3);
  await page.getByRole('button', { name: 'Still sprites' }).click();
  await expect(zone(page, 'Table').locator('.sprite canvas')).toHaveCount(3);
  await expect(zone(page, 'Table').locator('.sprite img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Animate sprites' }).click();
  await expect(zone(page, 'Table').locator('.sprite img')).toHaveCount(3);
});

test('the draft and the current viewer survive a reload', async ({ page }) => {
  await start(page);
  await roll(page);
  await switchViewer(page, 'Player 1');
  await page.reload();
  await expect(viewerButton(page, 'Player 1')).toHaveAttribute('aria-pressed', 'true');
  await expect(cards(page, 'Table')).toHaveCount(3);
  await expect(page.locator('.log li')).toHaveCount(1);
});
