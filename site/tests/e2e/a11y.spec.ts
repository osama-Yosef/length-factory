/**
 * T123 — Accessibility (FR-054): every public page passes axe's WCAG 2.1 AA rules
 * (contrast ≥ 4.5:1, labels, alt text, landmarks, ARIA), and the main flow works with
 * the keyboard alone, with a visible focus ring.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PAGES = ['/', '/models', '/models/tolo-saqet', '/offers', '/privacy', '/login', '/register'];

for (const theme of ['dark', 'light'] as const)
  for (const path of PAGES) {
    test(`axe WCAG AA (${theme}): ${path}`, async ({ page }) => {
      // settled layout, no mid-animation colours; the device asks for this mode
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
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

test('the mode switch flips the colours and is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'حوّل للوضع النهاري' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'حوّل للوضع الليلي' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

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
