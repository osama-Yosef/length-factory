/**
 * T097 — Catalog changes (FR-012, FR-046): any price change is logged with old and new
 * values, and the website is told to refresh the catalog and the model's page.
 * Run with: npm run test:integration -w functions
 */
import type { Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { diffPrices, handleModelWrite, revalidateTagsFor } from '../../src/triggers/onModelWrite.js';
import { initTestApp, resetEmulators } from './helpers.js';

let db: Firestore;

beforeAll(() => {
  db = initTestApp();
});

beforeEach(async () => {
  await resetEmulators();
});

const model = (over: Record<string, unknown> = {}) => ({
  name: 'طوله ساقط',
  slug: 'tolo-saqet',
  status: 'published',
  thicknesses: [
    { id: 't1', label: '1 مم', valueMm: 1, priceCents: 30000, isActive: true },
    { id: 't2', label: '1.5 مم', valueMm: 1.5, priceCents: 36000, isActive: true },
  ],
  bodyColors: [{ id: 'b1', name: 'أسود', hex: '#111111', surchargeCents: 0, isActive: true }],
  accessoryColors: [{ id: 'a1', name: 'كروم', hex: '#CCCCCC', surchargeCents: 1500, isActive: true }],
  ...over,
});

const events = async () => (await db.collection('securityEvents').where('type', '==', 'price_change').get()).docs.map((d) => d.data());

describe('diffPrices', () => {
  it('finds thickness price and color surcharge changes, with old and new values', () => {
    const before = model();
    const after = model({
      thicknesses: [before.thicknesses[0], { ...before.thicknesses[1], priceCents: 38000 }],
      accessoryColors: [{ ...before.accessoryColors[0], surchargeCents: 2000 }],
    });
    expect(diffPrices(before, after)).toEqual([
      { kind: 'thickness', id: 't2', label: '1.5 مم', oldCents: 36000, newCents: 38000 },
      { kind: 'accessoryColor', id: 'a1', label: 'كروم', oldCents: 1500, newCents: 2000 },
    ]);
  });

  it('ignores new options, renames and the active switch', () => {
    const before = model();
    const after = model({
      thicknesses: [...before.thicknesses, { id: 't3', label: '2 مم', valueMm: 2, priceCents: 42000, isActive: true }],
      bodyColors: [{ ...before.bodyColors[0], name: 'أسود مطفي', isActive: false }],
    });
    expect(diffPrices(before, after)).toEqual([]);
  });
});

describe('revalidateTagsFor', () => {
  it('refreshes the catalog and the page of the old and the new slug', () => {
    expect(revalidateTagsFor(model(), model({ slug: 'tolo-2' }))).toEqual(['catalog', 'model:tolo-saqet', 'model:tolo-2']);
    expect(revalidateTagsFor(undefined, model())).toEqual(['catalog', 'model:tolo-saqet']);
  });
});

describe('handleModelWrite', () => {
  it('logs one price_change event per write with every change, and revalidates', async () => {
    const revalidate = vi.fn(async () => true);
    const before = model();
    const after = model({ thicknesses: [{ ...before.thicknesses[0], priceCents: 31000 }, before.thicknesses[1]] });

    await handleModelWrite({ modelId: 'm1', before, after, actorUid: 'boss', revalidate });

    const ev = await events();
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      actor: { uid: 'boss', role: 'admin' },
      details: { modelId: 'm1', modelName: 'طوله ساقط', changes: [{ kind: 'thickness', id: 't1', oldCents: 30000, newCents: 31000 }] },
    });
    expect(revalidate).toHaveBeenCalledWith(['catalog', 'model:tolo-saqet']);
  });

  it('only revalidates when no price changed (and for a new model)', async () => {
    const revalidate = vi.fn(async () => true);
    await handleModelWrite({ modelId: 'm1', before: model(), after: model({ name: 'اسم جديد' }), revalidate });
    await handleModelWrite({ modelId: 'm2', before: undefined, after: model({ slug: 'new' }), revalidate });
    expect(await events()).toEqual([]);
    expect(revalidate).toHaveBeenCalledTimes(2);
  });

  it('does nothing when only updatedAt changed', async () => {
    const revalidate = vi.fn(async () => true);
    await handleModelWrite({ modelId: 'm1', before: model({ updatedAt: 1 }), after: model({ updatedAt: 2 }), revalidate });
    expect(revalidate).not.toHaveBeenCalled();
  });

  it('a failing website call never fails the trigger', async () => {
    const revalidate = vi.fn(async () => false);
    await expect(handleModelWrite({ modelId: 'm1', before: model(), after: model({ status: 'hidden' }), revalidate })).resolves.toBeUndefined();
  });
});
