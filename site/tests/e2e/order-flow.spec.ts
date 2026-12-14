/**
 * T120 — quickstart.md scenarios 1–7 and 15–16, end to end, on the emulators:
 * a new customer signs up, configures and orders, the factory approves, offers come and go.
 * One customer walks through every step, so the tests run in order.
 */
import { expect, test, type Page } from '@playwright/test';

import { approveOrder, signInAs } from './client-ops';
import { db, eventually, publishCatalog, Timestamp, uniqueEmail, uniquePhone } from './emulator';

test.describe.configure({ mode: 'serial' });

const email = uniqueEmail();
const phone = uniquePhone();
// Generated per run; only valid on the emulator.
const password = `E2e-${Math.random().toString(36).slice(2)}-Zq9!`;
let customerUid = '';
let storage: Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>;

async function fillStep1(page: Page) {
  await page.goto('/register');
  await page.getByLabel('الاسم').fill('عميل اختبار');
  await page.getByLabel('رقم الموبايل').fill(phone);
  await page.getByRole('button', { name: 'التالي' }).click();
}

const preview = (page: Page) => page.locator('[role="img"][aria-label*="طوله ساقط"]').first();
/** Background colours of the body and accessory tint layers of the preview. */
const tints = (page: Page) =>
  preview(page)
    .locator('div[aria-hidden]')
    .evaluateAll((els) => els.slice(0, 2).map((e) => getComputedStyle(e).backgroundColor));

test('1 · a weak password is refused', async ({ page }) => {
  await fillStep1(page);
  await page.getByLabel('البريد الإلكتروني').fill(email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill('password123');
  await page.getByLabel('أكّد كلمة المرور').fill('password123');
  await page.getByRole('button', { name: 'اعمل الحساب' }).click();
  await expect(page.getByText(/كلمة المرور ضعيفة/)).toBeVisible();
  await expect(page).toHaveURL(/\/register/);
});

test('2 · a strong password signs up, and the session survives a browser restart', async ({
  page,
  browser,
}) => {
  await fillStep1(page);
  await page.getByLabel('البريد الإلكتروني').fill(email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await page.getByLabel('أكّد كلمة المرور').fill(password);
  await page.getByRole('button', { name: 'اعمل الحساب' }).click();
  await expect(page).toHaveURL(/\/models/, { timeout: 30_000 });

  const user = await eventually(
    async () => (await db.collection('users').where('email', '==', email).get()).docs[0],
  );
  customerUid = user.id;
  expect(user.data().verified).toBe(false);

  // "Close the browser and open it again": a brand-new context with the saved storage.
  storage = await page.context().storageState({ indexedDB: true });
  const again = await browser.newContext({ storageState: storage });
  const p2 = await again.newPage();
  await p2.goto('/account');
  await expect(p2).toHaveURL(/\/account/);
  await expect(p2.getByText('عميل اختبار').first()).toBeVisible();
  await again.close();
});

test.describe('signed in', () => {
  test.use({ storageState: async ({}, provide) => provide(storage) });

  test('3 · picking a body colour tints the body only, with a short animation', async ({
    page,
  }) => {
    await page.goto('/models/tolo-saqet');
    await expect(preview(page)).toBeVisible();
    const [body0, acc0] = await tints(page);
    expect(
      await preview(page)
        .locator('div[aria-hidden]')
        .first()
        .evaluate((e) => getComputedStyle(e).transitionDuration),
    ).toBe('0.4s');

    await page.getByRole('button', { name: /^أحمر/ }).click();
    await expect.poll(async () => (await tints(page))[0]).not.toBe(body0);
    expect((await tints(page))[1]).toBe(acc0);
  });

  test('4 · thickness 2 mm + a premium accessory colour = 2 mm price + surcharge', async ({
    page,
  }) => {
    await page.goto('/models/tolo-saqet');
    await page.getByRole('button', { name: /2 مم/ }).click();
    await page.getByRole('button', { name: /^نحاسي مميز/ }).click();
    const price = page.locator('section[aria-labelledby="price-title"]');
    await expect(price).toContainText('600.00');
    await expect(price).toContainText('20.00');
    await expect(price).toContainText('620.00');
  });

  test('5 · the same model in two colours is two cart lines', async ({ page }) => {
    await page.goto('/models/tolo-saqet');
    await page.getByRole('button', { name: /^أحمر/ }).click();
    await page.getByRole('button', { name: 'أضف للسلة' }).click();
    await expect(page.getByText(/اتضاف للسلة/).first()).toBeVisible();
    await page.getByRole('button', { name: /^أزرق ملكي/ }).click();
    await page.getByRole('button', { name: 'أضف للسلة' }).click();

    await page.goto('/cart');
    await expect(page.getByRole('list', { name: 'أصناف السلة' }).getByRole('listitem')).toHaveCount(
      2,
    );
  });

  test('5b · a cart line can be edited in place; the same choice twice becomes one line', async ({
    page,
  }) => {
    await page.goto('/cart');
    const items = page.getByRole('list', { name: 'أصناف السلة' }).getByRole('listitem');
    await expect(items).toHaveCount(2);

    // Change the thickness of the first line: still two lines, the first one now 2 مم.
    await items.first().getByRole('button', { name: /^عدّل/ }).click();
    await items.first().getByRole('button', { name: /2 مم/ }).click();
    await items.first().getByRole('button', { name: 'احفظ التعديل' }).click();
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText('2 مم');

    // Make the first line identical to the second: they become one line of 2 pieces.
    const second = await items.nth(1).innerText();
    const thickness = second.match(/التخانة:\s*([^·]+)·/)?.[1]?.trim() ?? '';
    const body = second.match(/الجسم:\s*([^·\n]+)/)?.[1]?.trim() ?? '';
    await items.first().getByRole('button', { name: /^عدّل/ }).click();
    await items
      .first()
      .getByRole('button', { name: new RegExp(thickness) })
      .click();
    await items
      .first()
      .getByRole('button', { name: new RegExp(`^${body}`) })
      .click();
    await items.first().getByRole('button', { name: 'احفظ التعديل' }).click();
    await expect(items).toHaveCount(1);
    await expect(items.first().getByRole('spinbutton')).toHaveValue('2');
  });

  test("6 · a new customer's order waits for approval: not in the factory, no charge", async ({
    page,
  }) => {
    await page.goto('/cart');
    await expect(page.getByText('الإجمالي التقديري').first()).toBeVisible();
    await page.getByRole('button', { name: 'ابعت الطلب' }).click();
    await expect(page.getByText('طلبك وصل للمصنع')).toBeVisible({
      timeout: 30_000,
    });

    const order = await eventually(
      async () =>
        (await db.collection('orders').where('customerId', '==', customerUid).get()).docs[0],
    );
    expect(order.data().status).toBe('awaiting_approval');
    expect((await db.doc(`productionOrders/${order.id}`).get()).exists).toBe(false);
    expect((await db.doc(`users/${customerUid}`).get()).data()?.balanceCents ?? 0).toBe(0);
    expect((await db.doc(`users/${customerUid}`).get()).data()?.pendingOrders).toBe(1);
    expect((await db.doc(`carts/${customerUid}`).get()).exists).toBe(false);
  });

  test('7 · the admin approves: in the factory, charged and verified within 5 s', async () => {
    const order = (await db.collection('orders').where('customerId', '==', customerUid).get())
      .docs[0]!;
    const admin = await signInAs('admin');
    await approveOrder(admin, order.id);
    await admin.close();

    await eventually(
      async () => (await db.doc(`productionOrders/${order.id}`).get()).exists,
      5_000,
    );
    const user = (await db.doc(`users/${customerUid}`).get()).data()!;
    const approved = (await db.doc(`orders/${order.id}`).get()).data()!;
    expect(user.balanceCents).toBe(approved.totalCents);
    expect(user.verified).toBe(true);
    expect(user.pendingOrders).toBe(0);
    expect(approved.orderNumber).toMatch(/^LF-\d+$/);
  });

  test('15 · an offer shows on /offers, disappears when it ends, and the cart says so', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const title = `عرض اختبار ${Date.now()}`;
    const endsAt = Date.now() + 40_000;
    const ref = await db.collection('offers').add({
      kind: 'discount',
      title,
      // A model with no other discount, so its price really goes back to normal.
      modelIds: ['tolo-saqet'],
      discountType: 'percent',
      value: 20,
      startsAt: Timestamp.fromMillis(Date.now() - 60_000),
      endsAt: Timestamp.fromMillis(endsAt),
      isActive: true,
    });
    try {
      // The admin app republishes the website catalog with every offer save.
      await publishCatalog();
      // The page is static: the new offer appears when the live catalog read lands.
      await page.goto('/offers');
      await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 });

      // Put the discounted model in the cart while the offer runs.
      await page.goto('/models/tolo-saqet');
      await page.getByRole('button', { name: 'أضف للسلة' }).click();
      await expect(page.getByText(/اتضاف للسلة/).first()).toBeVisible();

      await page.goto('/offers');
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await page.waitForTimeout(Math.max(0, endsAt - Date.now()) + 2_000);
      await expect(page.getByRole('heading', { name: title })).toHaveCount(0); // gone on time, no reload

      await page.goto('/cart');
      await expect(page.getByRole('status').filter({ hasText: title })).toContainText('خلص');
    } finally {
      await ref.delete();
      await publishCatalog();
    }
  });

  test('16 · with reduced motion the colour changes instantly', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/models/tolo-saqet');
    await expect(preview(page)).toBeVisible();
    const layer = preview(page).locator('div[aria-hidden]').first();
    // Instant: the global reduced-motion rule leaves at most 0.01 ms.
    await expect
      .poll(() => layer.evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration)))
      .toBeLessThan(0.02);
    await page.getByRole('button', { name: /^أزرق ملكي/ }).click();
    // Nothing animates inside the product image (the swatch buttons' own 0.01 ms focus
    // transitions are not part of the recolour).
    const running = await preview(page).evaluate(
      (img) =>
        document
          .getAnimations()
          .filter(
            (a) =>
              a.playState === 'running' &&
              img.contains((a.effect as KeyframeEffect).target as Node),
          ).length,
    );
    expect(running).toBe(0);
  });
});
