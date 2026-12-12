'use client';

/**
 * T068 — The model page's interactive part: live preview, thickness and colour pickers,
 * a live price breakdown (FR-009a), note, quantity and "add to cart".
 * Prices are computed with the same @lf/shared code the admin app's Dart port matches
 * (shared fixtures); the admin app prices the order again when it approves it.
 */
import {
  formatEGP,
  formatSurcharge,
  priceCartLine,
  type DiscountOffer,
  type PricedLine,
} from '@lf/shared';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';

import { useFlyToCart } from '@/components/cart/FlyToCart';
import { ModelPreview } from '@/components/model-preview/ModelPreview';
import { ColorPicker, QuantityStepper, ThicknessPicker } from '@/components/model-preview/pickers';
import { CountUp } from '@/components/motion';
import { Countdown } from '@/components/offers/Countdown';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useCart } from '@/lib/cart';
import { CartFullError } from '@/lib/cart-logic';
import { discountOffersFor, type CatalogModel } from '@/lib/catalog-shape';
import { useLiveCatalog } from '@/lib/live-catalog';

const cheapest = <T extends { surchargeCents: number }>(list: T[]) =>
  list.reduce((best, c) => (c.surchargeCents < best.surchargeCents ? c : best), list[0]!);

export function ModelConfigurator({
  model: builtModel,
  offers: builtOffers,
}: {
  model: CatalogModel;
  offers: DiscountOffer[];
}) {
  // T139 — the page was built earlier; prices and options switch to the live catalog.
  const live = useLiveCatalog();
  const model = live?.models.find((m) => m.id === builtModel.id) ?? builtModel;
  const offers = useMemo(
    () => (live ? discountOffersFor(live.offers, builtModel.id) : builtOffers),
    [live, builtModel.id, builtOffers],
  );
  const cart = useCart();
  const toast = useToast();
  const fly = useFlyToCart();
  const addRef = useRef<HTMLButtonElement>(null);

  const [pickedThickness, setThicknessId] = useState(model.thicknesses[0]!.id);
  const [pickedBody, setBodyColorId] = useState(cheapest(model.bodyColors).id);
  const [pickedAccessory, setAccessoryColorId] = useState(cheapest(model.accessoryColors).id);
  // A choice the live catalog no longer offers falls back to the default one.
  const thicknessId = model.thicknesses.some((t) => t.id === pickedThickness)
    ? pickedThickness
    : model.thicknesses[0]!.id;
  const bodyColorId = model.bodyColors.some((c) => c.id === pickedBody)
    ? pickedBody
    : cheapest(model.bodyColors).id;
  const accessoryColorId = model.accessoryColors.some((c) => c.id === pickedAccessory)
    ? pickedAccessory
    : cheapest(model.accessoryColors).id;
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  // Offers are checked against the time the page opened; the server re-checks on confirm.
  const [now] = useState(() => Date.now());

  const bodyColor = model.bodyColors.find((c) => c.id === bodyColorId)!;
  const accessoryColor = model.accessoryColors.find((c) => c.id === accessoryColorId)!;

  const priced: PricedLine = useMemo(
    () =>
      priceCartLine({
        line: {
          lineId: 'preview',
          kind: 'model',
          modelId: model.id,
          thicknessId,
          bodyColorId,
          accessoryColorId,
          quantity,
        },
        models: { [model.id]: model },
        offers,
        now,
      }),
    [model, offers, now, thicknessId, bodyColorId, accessoryColorId, quantity],
  );
  const b = priced.breakdown!;
  const discountPerUnit = priced.discountCents / quantity;
  const activeOffer = priced.offer ? offers.find((o) => o.id === priced.offer!.offerId) : undefined;

  async function add() {
    setAdding(true);
    try {
      await cart.addModel({
        modelId: model.id,
        thicknessId,
        bodyColorId,
        accessoryColorId,
        quantity,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      fly(addRef.current, { body: bodyColor.hex, accessory: accessoryColor.hex });
      toast.show(`اتضاف للسلة: ${quantity} × ${model.name}`, 'success');
      setQuantity(1);
      setNote('');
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
    <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:gap-12">
      {/* studio-lit stage */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="relative overflow-hidden rounded-lg border border-hairline bg-[radial-gradient(ellipse_at_50%_35%,#2a313c_0%,#14181e_55%,#0b0d10_100%)] p-4 sm:p-8">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 start-1/2 h-64 w-[70%] -translate-x-1/2 rounded-full bg-white/10 blur-3xl"
          />
          <ModelPreview
            modelName={model.name}
            baseImage={model.baseImage}
            bodyMask={model.bodyMask}
            accessoryMask={model.accessoryMask}
            comboImages={model.comboImages}
            bodyColor={bodyColor}
            accessoryColor={accessoryColor}
            priority
          />
        </div>
      </div>

      <div className="flex flex-col gap-7">
        <ThicknessPicker
          options={model.thicknesses}
          value={thicknessId}
          onChange={setThicknessId}
        />
        <ColorPicker
          label="لون الجسم"
          options={model.bodyColors}
          value={bodyColorId}
          onChange={setBodyColorId}
        />
        <ColorPicker
          label="لون الكماليات"
          options={model.accessoryColors}
          value={accessoryColorId}
          onChange={setAccessoryColorId}
        />

        <div className="flex flex-wrap items-end gap-6">
          <QuantityStepper value={quantity} onChange={setQuantity} />
          <div className="flex min-w-56 flex-1 flex-col gap-2.5">
            <label htmlFor="line-note" className="text-sm font-medium text-ink-muted">
              ملاحظة على الصنف (اختياري)
            </label>
            <input
              id="line-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثلاً: بدون شعار"
              className="h-11 rounded-sm border border-hairline bg-graphite-900/80 px-4 placeholder:text-ink-faint focus:border-brand-blue-light focus:outline-none"
            />
          </div>
        </div>

        {/* FR-009a: how the price is built */}
        <section aria-labelledby="price-title" className="glass rounded-md p-5">
          <h2 id="price-title" className="sr-only">
            تفاصيل السعر
          </h2>
          <dl className="flex flex-col gap-2 text-sm">
            <Row
              label={`التخانة ${priced.options!.thickness.label}`}
              value={formatEGP(b.thicknessCents)}
            />
            <Row
              label={`لون الجسم: ${bodyColor.name}`}
              value={formatSurcharge(b.bodySurchargeCents) ?? 'بدون زيادة'}
            />
            <Row
              label={`لون الكماليات: ${accessoryColor.name}`}
              value={formatSurcharge(b.accessorySurchargeCents) ?? 'بدون زيادة'}
            />
            <div className="my-1 h-px bg-hairline" />
            <Row label="سعر القطعة" value={formatEGP(priced.unitPriceCents)} strong />
            {priced.discountCents > 0 ? (
              <Row
                label={`خصم: ${priced.offer?.title}`}
                value={`− ${formatEGP(discountPerUnit)} للقطعة`}
                tone="success"
              />
            ) : null}
            {activeOffer ? (
              <p className="text-end text-xs text-brand-orange">
                <Countdown to={activeOffer.endsAt} label="العرض بيخلص بعد" />
              </p>
            ) : null}
          </dl>
          <div className="mt-4 flex items-end justify-between gap-4 border-t border-hairline pt-4">
            <span className="text-ink-muted">
              الإجمالي <span className="tabular">({quantity} قطعة)</span>
            </span>
            <span className="flex items-baseline gap-2">
              {priced.discountCents > 0 ? (
                <s className="tabular text-base text-ink-faint">
                  {formatEGP(priced.subtotalCents)}
                </s>
              ) : null}
              <span className="font-display text-3xl font-extrabold">
                <CountUp value={priced.lineTotalCents} format={(n) => formatEGP(Math.round(n))} />
              </span>
            </span>
          </div>
        </section>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            ref={addRef}
            size="lg"
            className="flex-1"
            onClick={add}
            loading={adding}
            disabled={cart.status !== 'ready'}
          >
            أضف للسلة
          </Button>
          <Link
            href="/cart"
            className="glass inline-flex h-14 items-center justify-center rounded-sm px-6 text-ink-muted hover:text-ink"
          >
            روح للسلة
          </Link>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: 'success';
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className={tone === 'success' ? 'text-success' : 'text-ink-muted'}>{label}</dt>
      <dd
        className={`tabular ${strong ? 'font-bold text-ink' : ''} ${tone === 'success' ? 'text-success' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}
