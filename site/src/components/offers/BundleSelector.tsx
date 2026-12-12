'use client';

/**
 * T119 — Choosing a bundle: thickness and both colours for each model in it, a live price
 * (bundle price + premium colour surcharges when the offer allows them), then ONE bundle
 * line goes to the cart. The server prices it again on confirm.
 */
import { formatEGP, priceCartLine, type BundleOffer, type BundleSelection } from '@lf/shared';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useFlyToCart } from '@/components/cart/FlyToCart';
import { ModelPreview } from '@/components/model-preview/ModelPreview';
import { ColorPicker, QuantityStepper, ThicknessPicker } from '@/components/model-preview/pickers';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useCart } from '@/lib/cart';
import { CartFullError, MAX_BUNDLE_QTY } from '@/lib/cart-logic';
import type { CatalogModel } from '@/lib/catalog-shape';

const cheapest = <T extends { surchargeCents: number }>(list: T[]) =>
  list.reduce((best, c) => (c.surchargeCents < best.surchargeCents ? c : best), list[0]!);

export function initialSelections(
  bundle: BundleOffer,
  models: Record<string, CatalogModel>,
): BundleSelection[] {
  return bundle.items.map((i) => {
    const m = models[i.modelId]!;
    return {
      modelId: m.id,
      thicknessId: m.thicknesses[0]!.id,
      bodyColorId: cheapest(m.bodyColors).id,
      accessoryColorId: cheapest(m.accessoryColors).id,
    };
  });
}

export function BundleSelector({
  bundle,
  models,
  open,
  onClose,
}: {
  bundle: BundleOffer;
  models: Record<string, CatalogModel>;
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const cart = useCart();
  const toast = useToast();
  const fly = useFlyToCart();
  const [selections, setSelections] = useState(() => initialSelections(bundle, models));
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const priced = useMemo(() => {
    try {
      return priceCartLine({
        line: { lineId: 'preview', kind: 'bundle', offerId: bundle.id, selections, quantity },
        models,
        offers: [bundle],
        now,
      });
    } catch {
      return null; // expired while open: the button turns off and says so
    }
  }, [bundle, models, selections, quantity, now]);

  const set = (modelId: string, patch: Partial<BundleSelection>) =>
    setSelections((list) => list.map((s) => (s.modelId === modelId ? { ...s, ...patch } : s)));

  async function add() {
    setAdding(true);
    try {
      await cart.addBundle({
        offerId: bundle.id,
        selections,
        quantity,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      const first = selections[0]!;
      const m = models[first.modelId]!;
      fly(addRef.current, {
        body: m.bodyColors.find((c) => c.id === first.bodyColorId)!.hex,
        accessory: m.accessoryColors.find((c) => c.id === first.accessoryColorId)!.hex,
      });
      toast.show(`اتضاف للسلة: ${quantity} × ${bundle.title}`, 'success');
      onClose();
    } catch (err) {
      toast.show(
        err instanceof CartFullError ? err.message : 'ماقدرناش نضيف للسلة. جرّب تاني.',
        'error',
      );
    } finally {
      setAdding(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby={`bundle-${bundle.id}-title`}
      className="m-auto max-h-[92dvh] w-[min(960px,96vw)] overflow-y-auto rounded-lg border border-hairline bg-graphite-950 p-0 text-ink backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-hairline bg-graphite-950/95 px-5 py-4 backdrop-blur">
        <div>
          <h2 id={`bundle-${bundle.id}-title`} className="font-display text-xl font-bold">
            {bundle.title}
          </h2>
          <p className="text-sm text-ink-muted">اختار التخانة والألوان لكل موديل في الباكدج</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-10 place-items-center rounded-full text-2xl text-ink-muted hover:bg-white/10 hover:text-ink"
          aria-label="اقفل"
        >
          ×
        </button>
      </div>

      <div className="flex flex-col gap-6 p-5">
        {bundle.items.map((item) => {
          const m = models[item.modelId]!;
          const s = selections.find((x) => x.modelId === m.id)!;
          const body = m.bodyColors.find((c) => c.id === s.bodyColorId)!;
          const acc = m.accessoryColors.find((c) => c.id === s.accessoryColorId)!;
          return (
            <section
              key={m.id}
              className="glass grid gap-5 rounded-md p-4 md:grid-cols-[220px_1fr]"
            >
              <div>
                <div className="rounded-md bg-[radial-gradient(ellipse_at_50%_30%,#262c36_0%,#12151a_70%)] p-3">
                  <ModelPreview
                    modelName={m.name}
                    baseImage={m.baseImage}
                    bodyMask={m.bodyMask}
                    accessoryMask={m.accessoryMask}
                    comboImages={m.comboImages}
                    bodyColor={body}
                    accessoryColor={acc}
                    width={440}
                  />
                </div>
                <h3 className="mt-3 font-display text-lg font-bold">
                  {m.name} <span className="tabular text-brand-orange">×{item.quantity}</span>
                </h3>
              </div>
              <div className="flex flex-col gap-5">
                <ThicknessPicker
                  options={m.thicknesses}
                  value={s.thicknessId}
                  onChange={(id) => set(m.id, { thicknessId: id })}
                />
                <ColorPicker
                  label="لون الجسم"
                  options={m.bodyColors}
                  value={s.bodyColorId}
                  onChange={(id) => set(m.id, { bodyColorId: id })}
                />
                <ColorPicker
                  label="لون الكماليات"
                  options={m.accessoryColors}
                  value={s.accessoryColorId}
                  onChange={(id) => set(m.id, { accessoryColorId: id })}
                />
              </div>
            </section>
          );
        })}

        <div className="flex flex-wrap items-end gap-6">
          <QuantityStepper value={quantity} onChange={setQuantity} max={MAX_BUNDLE_QTY} />
          <div className="flex min-w-56 flex-1 flex-col gap-2.5">
            <label
              htmlFor={`bundle-${bundle.id}-note`}
              className="text-sm font-medium text-ink-muted"
            >
              ملاحظة (اختياري)
            </label>
            <input
              id={`bundle-${bundle.id}-note`}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-11 rounded-sm border border-hairline bg-graphite-900/80 px-4 placeholder:text-ink-faint focus:border-brand-blue-light focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-col gap-3 border-t border-hairline bg-graphite-950/95 px-5 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        {priced ? (
          <div className="flex flex-wrap items-baseline gap-3">
            {priced.subtotalCents > priced.lineTotalCents ? (
              <s className="tabular text-ink-faint">{formatEGP(priced.subtotalCents)}</s>
            ) : null}
            <span className="tabular font-display text-2xl font-extrabold">
              {formatEGP(priced.lineTotalCents)}
            </span>
            {priced.subtotalCents > priced.lineTotalCents ? (
              <span className="text-sm text-success">
                وفّرت {formatEGP(priced.subtotalCents - priced.lineTotalCents)}
              </span>
            ) : null}
            {bundle.allowSurcharges && priced.unitPriceCents > bundle.bundlePriceCents ? (
              <span className="text-xs text-ink-muted">
                شامل زيادة الألوان المميزة{' '}
                {formatEGP(priced.unitPriceCents - bundle.bundlePriceCents)}
              </span>
            ) : null}
          </div>
        ) : (
          <p className="text-danger">العرض ده خلص.</p>
        )}
        <Button
          ref={addRef}
          size="lg"
          onClick={add}
          loading={adding}
          disabled={!priced || cart.status !== 'ready'}
        >
          أضف الباكدج للسلة
        </Button>
      </div>
    </dialog>
  );
}
