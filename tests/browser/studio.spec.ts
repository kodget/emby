import { test, expect } from '@playwright/test';
test.setTimeout(180000);

test('study studio landing has usable demos, pricing and responsive compositions', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(test.info().project.use.baseURL!).origin) return route.continue();
    return route.abort();
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Study for exams');
  await expect(page.locator('.studio-section-number')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Ask', exact: true }).click();
  await expect(page.getByRole('tabpanel')).toContainText('How should I break down this slide?');
  await page.getByRole('tab', { name: 'Recall', exact: true }).click();
  await page.getByRole('tabpanel').getByRole('button', { name: 'Reveal flashcard answer' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Retrieving an answer');
  await page.getByRole('tab', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Recalling an answer before checking notes' }).click();
  await expect(page.getByText('That’s the idea.')).toBeVisible();
  await page.getByRole('button', { name: 'Yearly', exact: true }).click();
  await expect(page.locator('#pricing')).toContainText('₦29,990');
  await page.getByRole('button', { name: 'Monthly', exact: true }).click();
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.test-results-uploads/studio-landing-${width}.png`, fullPage: true });
  }
});

test('the cover strip stays in place and the study preview works from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await menu.click();
  await expect(page.locator('#landing-menu').getByRole('link', { name: 'Pricing' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');

  const read = page.getByRole('tab', { name: 'Read', exact: true });
  await read.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Ask', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Recall', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(read).toBeFocused();

  const panel = page.getByRole('tabpanel');
  const answer = panel.locator('#forearm-answer');
  const strip = panel.locator('.cover-strip');
  await expect(answer).toBeEmpty();
  await page.evaluate(() => document.fonts.ready);
  await panel.getByRole('button', { name: 'Reveal answer' }).focus();
  const before = await strip.boundingBox();
  expect(before?.height).toBe(44);
  await panel.getByRole('button', { name: 'Reveal answer' }).press('Enter');
  await expect(answer).toHaveText('Radius');
  await expect(strip).toHaveCount(1);
  expect(await strip.boundingBox()).toEqual(before);
  await panel.getByRole('button', { name: /Cover answer/ }).press('Space');
  await expect(answer).toBeEmpty();
});

test('landing artwork keeps the original logo proportions and square decorative tiles', async ({ page }) => {
  await page.goto('/');
  for (const [region, variant] of [['header', 'primary'], ['footer', 'reverse']]) {
    const logo = page.locator(region).getByAltText('Emby', { exact: true });
    await expect(logo).toHaveAttribute('src', '/brand/logo/Emby-' + variant + '.svg');
    const box = await logo.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(96);
    expect(box!.width / box!.height).toBeCloseTo(394 / 129, 1);
  }
  for (const [purpose, tile] of [['cover', 'Page-Turn-Ink'], ['announcement', 'Index-Violet'], ['practical', 'Focus-Lime']]) {
    const divider = page.locator('[data-pattern="' + purpose + '"]');
    await expect(divider).toBeVisible();
    await expect(divider).toHaveAttribute('aria-hidden', 'true');
    await expect(divider).toBeEmpty();
    await expect(divider).toHaveCSS('background-image', new RegExp(tile + '\\.svg'));
    await expect(divider).toHaveCSS('background-size', '256px 256px');
  }
  const icon = page.getByRole('tab', { name: 'Read', exact: true }).locator('use');
  await expect(icon).toHaveAttribute('href', '/brand/emby-icons.svg#emby-read');
  await expect(icon).toBeVisible();
});
