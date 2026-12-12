/**
 * T123 — Accessibility (FR-054): every public page passes axe's WCAG 2.1 AA rules
 * (contrast ≥ 4.5:1, labels, alt text, landmarks, ARIA), and the main flow works with
 * the keyboard alone, with a visible focus ring.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PAGES = ['/', '/models', '/models/tolo-saqet', '/offers', '/login', '/register'];

for (const path of PAGES) {
  test(`axe WCAG AA: ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // settled layout, no mid-animation colours
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const summary = violations.map(
      (v) => `${v.id} (${v.impact}): ${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')}`,
    );
    expect(summary, summary.join('\n')).toEqual([]);
  });
}

test('keyboard only: choose a colour and add to the cart, with a visible focus ring', async ({
  page,
}) => {
  await page.goto('/models/tolo-saqet');
  const red = page.getByRole('button', { name: /^أحمر/ });
  await red.focus();
  const outline = await red.evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(outline).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(red).toHaveAttribute('aria-pressed', 'true');

  const add = page.getByRole('button', { name: 'أضف للسلة' });
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/اتضاف للسلة/).first()).toBeVisible();
});
