'use client';

/**
 * T073 — The cart: every line with its options and price breakdown, editable quantity and
 * note, totals, the delivery estimate, and confirmation. Lines that changed in the catalog
 * since they were added are flagged and block confirmation until removed.
 */
import {
  formatEGP,
  formatSurcharge,
  type CartLine,
  type ColorOption,
  type ModelCartLine,
} from '@lf/shared';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';

import { ConfirmOrder, OrderPlaced, type PlaceOrderResult } from '@/components/cart/ConfirmOrder';
import {
  formatReadyDate,
  usePricedCart,
  type CartModelInfo,
  type CartRow,
} from '@/components/cart/use-priced-cart';
import { ModelPreview } from '@/components/model-preview/ModelPreview';
import { ColorPicker, QuantityStepper, ThicknessPicker } from '@/components/model-preview/pickers';
import { CountUp, useReducedMotionSafe } from '@/components/motion';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useCart } from '@/lib/cart';
import type { ModelLineOptions } from '@/lib/cart-logic';
import { useRequireCustomer } from '@/lib/session';

export function CartView() {
  const session = useRequireCustomer();
  const cart = useCart();
  const priced = usePricedCart(cart.lines);
  const [placed, setPlaced] = useState<PlaceOrderResult | null>(null);

  if (placed) return <OrderPlaced result={placed} />;
  if (session.status !== 'signed-in' || cart.status !== 'ready') return <CartSkeleton />;

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon="🛒"
        title="السلة فاضية"
        description="اختار موديل وحدد التخانة والألوان، وضيفه هنا."
        action={
          <Link
            href="/models"
            className="metal-blue inline-flex h-11 items-center rounded-sm px-6 font-medium text-white"
          >
            شوف الموديلات
          </Link>
        }
      />
    );
  }

  if (priced.status === 'error') return <ErrorState onRetry={priced.reload} />;
  if (priced.status === 'loading' || !priced.rows || !priced.totals) return <CartSkeleton />;

  const {
    rows,
    totals,
    hasProblems,
    estimatedDays,
    readyDate,
    models,
    expiredOffers = [],
  } = priced;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-4">
        {expiredOffers.length ? (
          <div
            role="status"
            className="rounded-md border border-warning/40 bg-warning/10 p-4 text-sm"
          >
            <p className="font-bold text-warning">
              {expiredOffers.length === 1
                ? `عرض "${expiredOffers[0]!.title}" خلص`
                : `العروض دي خلصت: ${expiredOffers.map((o) => o.title).join('، ')}`}
            </p>
            <p className="mt-1 text-ink-muted">
              الأصناف اللي كانت عليه رجعت لسعرها العادي، والأسعار اللي قدامك دلوقتي هي اللي هتتحسب.
            </p>
          </div>
        ) : null}
        <ul className="flex flex-col gap-4" aria-label="أصناف السلة">
          <AnimatePresence initial={false}>
            {rows.map((row) => (
              <LineItem key={row.line.lineId} row={row} models={models ?? {}} />
            ))}
          </AnimatePresence>
        </ul>
        <Link
          href="/models"
          className="flex h-12 items-center justify-center gap-2 rounded-md border border-dashed border-hairline text-sm font-medium text-ink-muted transition-colors hover:border-brand-blue-light hover:text-ink"
        >
          <span aria-hidden className="text-lg">
            +
          </span>
          ضيف موديل تاني للطلب
        </Link>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <section aria-labelledby="summary" className="glass flex flex-col gap-4 rounded-md p-5">
          <h2 id="summary" className="font-display text-xl font-bold">
            ملخص الطلب
          </h2>
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-muted">المجموع</dt>
              <dd className="tabular">{formatEGP(totals.subtotalCents)}</dd>
            </div>
            {totals.discountCents > 0 ? (
              <div className="flex justify-between text-success">
                <dt>الخصومات</dt>
                <dd className="tabular">− {formatEGP(totals.discountCents)}</dd>
              </div>
            ) : null}
            <div className="mt-2 flex items-end justify-between border-t border-hairline pt-3">
              <dt className="text-ink-muted">الإجمالي التقديري</dt>
              <dd className="font-display text-3xl font-extrabold">
                <CountUp value={totals.totalCents} format={(n) => formatEGP(Math.round(n))} />
              </dd>
            </div>
          </dl>

          <div className="flex items-start gap-3 rounded-sm bg-white/5 p-3 text-sm">
            <span aria-hidden className="mt-0.5 text-lg">
              🚚
            </span>
            <p>
              مدة التصنيع المتوقعة <strong className="tabular">{estimatedDays}</strong> أيام شغل،
              والاستلام تقريباً يوم <strong>{readyDate ? formatReadyDate(readyDate) : ''}</strong>.
              <span className="block text-xs text-ink-faint">
                الميعاد والسعر النهائي بيتحددوا لما المصنع يوافق على الطلب.
              </span>
            </p>
          </div>

          {hasProblems ? (
            <p
              role="alert"
              className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
            >
              فيه أصناف اتغيّرت في الكتالوج. امسحها الأول عشان تقدر تأكد.
            </p>
          ) : null}

          <ConfirmOrder
            draft={{
              uid: session.user.uid,
              name: session.profile?.name ?? '',
              phone: session.profile?.phone ?? '',
              lines: rows.flatMap((r) => (r.priced ? [{ line: r.line, priced: r.priced }] : [])),
              estimatedTotalCents: totals.totalCents,
              estimatedDays: estimatedDays ?? 3,
            }}
            disabled={hasProblems === true || !session.profile}
            onPlaced={setPlaced}
          />
        </section>
      </aside>
    </div>
  );
}

function LineItem({ row, models }: { row: CartRow; models: Record<string, CartModelInfo> }) {
  const cart = useCart();
  const { reduce } = useReducedMotionSafe();
  const { line, priced, problem } = row;
  const [note, setNote] = useState(line.note ?? '');
  const max = line.kind === 'bundle' ? 99 : 999;
  const model = line.kind === 'model' ? models[line.modelId] : undefined;
  // A line whose option was switched off can be fixed here instead of removed.
  const canEdit = line.kind === 'model' && model !== undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ModelLineOptions | null>(null);
  const open = canEdit && (editing || problem !== undefined);

  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0 } }
          : { opacity: 0, x: 40, transition: { duration: 0.25 } }
      }
      className={`glass flex flex-col gap-4 rounded-md p-4 sm:flex-row ${problem ? 'border-warning/50' : ''}`}
    >
      <div className="w-full shrink-0 rounded-sm bg-[radial-gradient(ellipse_at_50%_30%,#262c36_0%,#12151a_70%)] p-2 sm:w-40">
        <LineThumb
          line={line}
          models={models}
          priced={priced}
          draft={open && line.kind === 'model' ? (draft ?? pickDefaults(line, model!)) : null}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold">{lineTitle(line, priced, models)}</h3>
            {priced?.offer ? <p className="text-xs text-success">{priced.offer.title}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canEdit && !open ? (
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setEditing(true);
                }}
                className="rounded-sm px-2 py-1 text-sm text-brand-blue-light hover:bg-white/5"
                aria-label={`عدّل التخانة أو ألوان ${lineTitle(line, priced, models)}`}
              >
                عدّل
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void cart.remove(line.lineId)}
              className="rounded-sm px-2 py-1 text-sm text-ink-muted hover:bg-white/5 hover:text-danger"
              aria-label={`امسح ${lineTitle(line, priced, models)} من السلة`}
            >
              امسح
            </button>
          </div>
        </div>

        {problem ? (
          <p className="text-sm text-warning">
            {canEdit ? 'التخانة أو اللون ده مابقاش متاح. اختار تاني من تحت.' : problem}
          </p>
        ) : null}
        {open && line.kind === 'model' ? (
          <LineEditor
            line={line}
            model={model!}
            draft={draft ?? pickDefaults(line, model!)}
            onDraft={setDraft}
            canCancel={!problem}
            onCancel={() => {
              setEditing(false);
              setDraft(null);
            }}
            onSave={async (options) => {
              await cart.changeOptions(line.lineId, options);
              setEditing(false);
              setDraft(null);
            }}
          />
        ) : !problem ? (
          <LineOptions row={row} />
        ) : null}
        {line.kind === 'model' && model && !open ? (
          <Link
            href={`/models/${model.slug}`}
            className="self-start text-xs text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            عايز نفس الموديل بلون أو تخانة تانية كمان؟
          </Link>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <QuantityStepper
            value={line.quantity}
            max={max}
            onChange={(q) => void cart.update(line.lineId, { quantity: q })}
          />
          {priced ? (
            <div className="text-end">
              {priced.discountCents > 0 ? (
                <p className="tabular text-xs text-ink-faint line-through">
                  {formatEGP(priced.subtotalCents)}
                </p>
              ) : null}
              <p className="tabular font-display text-xl font-bold">
                {formatEGP(priced.lineTotalCents)}
              </p>
            </div>
          ) : null}
        </div>

        <input
          aria-label="ملاحظة على الصنف"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (line.note ?? '') && void cart.update(line.lineId, { note })}
          placeholder="ملاحظة على الصنف (اختياري)"
          className="h-10 rounded-sm border border-hairline bg-graphite-900/60 px-3 text-sm placeholder:text-ink-faint focus:border-brand-blue-light focus:outline-none"
        />
      </div>
    </motion.li>
  );
}

function lineTitle(
  line: CartLine,
  priced: CartRow['priced'],
  models: Record<string, CartModelInfo>,
): string {
  if (line.kind === 'bundle') return priced?.offer?.title ?? 'باكدج';
  return priced?.options?.modelName ?? models[line.modelId]?.name ?? 'موديل مش متاح';
}

function LineOptions({ row }: { row: CartRow }) {
  const p = row.priced!;
  if (p.kind === 'model' && p.options && p.breakdown) {
    const o = p.options;
    return (
      <dl className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
        <Opt
          label="التخانة"
          value={`${o.thickness.label} · ${formatEGP(p.breakdown.thicknessCents)}`}
        />
        <Opt
          label="الجسم"
          swatch={o.bodyColor.hex}
          value={`${o.bodyColor.name}${o.bodyColor.surchargeCents ? ` · ${formatSurcharge(o.bodyColor.surchargeCents)}` : ''}`}
        />
        <Opt
          label="الكماليات"
          swatch={o.accessoryColor.hex}
          value={`${o.accessoryColor.name}${o.accessoryColor.surchargeCents ? ` · ${formatSurcharge(o.accessoryColor.surchargeCents)}` : ''}`}
        />
        <Opt
          label="سعر القطعة"
          value={formatEGP(p.unitPriceCents - p.discountCents / p.quantity)}
        />
      </dl>
    );
  }
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {(p.bundleItems ?? []).map((i) => (
        <li key={i.modelId} className="flex flex-wrap items-center gap-2 text-ink-muted">
          <span className="text-ink">
            {i.quantity} × {i.modelName}
          </span>
          · {i.thickness.label} ·
          <span
            aria-hidden
            className="size-3 rounded-full border border-white/30"
            style={{ backgroundColor: i.bodyColor.hex }}
          />
          {i.bodyColor.name} /
          <span
            aria-hidden
            className="size-3 rounded-full border border-white/30"
            style={{ backgroundColor: i.accessoryColor.hex }}
          />
          {i.accessoryColor.name}
        </li>
      ))}
      <li className="tabular text-ink-muted">سعر الباكدج: {formatEGP(p.unitPriceCents)}</li>
    </ul>
  );
}

function Opt({ label, value, swatch }: { label: string; value: string; swatch?: string }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="text-ink-muted">{label}:</dt>
      <dd className="flex items-center gap-1.5">
        {swatch ? (
          <span
            aria-hidden
            className="size-3.5 rounded-full border border-white/30"
            style={{ backgroundColor: swatch }}
          />
        ) : null}
        <span className="tabular">{value}</span>
      </dd>
    </div>
  );
}

function LineThumb({
  line,
  models,
  priced,
  draft,
}: {
  line: CartLine;
  models: Record<string, CartModelInfo>;
  priced: CartRow['priced'];
  draft?: ModelLineOptions | null;
}) {
  const modelId = line.kind === 'model' ? line.modelId : line.selections[0]?.modelId;
  const model = modelId ? models[modelId] : undefined;
  const body = draft
    ? model?.bodyColors.find((c) => c.id === draft.bodyColorId)
    : line.kind === 'model'
      ? priced?.options?.bodyColor
      : priced?.bundleItems?.[0]?.bodyColor;
  const acc = draft
    ? model?.accessoryColors.find((c) => c.id === draft.accessoryColorId)
    : line.kind === 'model'
      ? priced?.options?.accessoryColor
      : priced?.bundleItems?.[0]?.accessoryColor;
  if (!model || !body || !acc)
    return <div className="aspect-[4/3] w-full rounded-sm bg-white/5" aria-hidden />;
  return (
    <ModelPreview
      modelName={model.name}
      baseImage={model.baseImage}
      bodyMask={model.bodyMask}
      accessoryMask={model.accessoryMask}
      comboImages={model.comboImages}
      bodyColor={body}
      accessoryColor={acc}
      width={320}
    />
  );
}

const activeOnly = <T extends { isActive: boolean }>(list: T[]) => list.filter((o) => o.isActive);

/** The line's current choice where it is still offered, otherwise the first one offered. */
function pickDefaults(line: ModelCartLine, model: CartModelInfo): ModelLineOptions {
  const pick = (list: { id: string; isActive: boolean }[], id: string) =>
    activeOnly(list).some((o) => o.id === id) ? id : (activeOnly(list)[0]?.id ?? id);
  return {
    thicknessId: pick(model.thicknesses, line.thicknessId),
    bodyColorId: pick(model.bodyColors, line.bodyColorId),
    accessoryColorId: pick(model.accessoryColors, line.accessoryColorId),
  };
}

function LineEditor({
  line,
  model,
  draft,
  onDraft,
  canCancel,
  onCancel,
  onSave,
}: {
  line: ModelCartLine;
  model: CartModelInfo;
  draft: ModelLineOptions;
  onDraft: (d: ModelLineOptions) => void;
  canCancel: boolean;
  onCancel: () => void;
  onSave: (d: ModelLineOptions) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const thicknesses = activeOnly(model.thicknesses);
  const bodies = activeOnly(model.bodyColors);
  const accs = activeOnly(model.accessoryColors);
  const t = thicknesses.find((x) => x.id === draft.thicknessId);
  const b: ColorOption | undefined = bodies.find((x) => x.id === draft.bodyColorId);
  const a: ColorOption | undefined = accs.find((x) => x.id === draft.accessoryColorId);
  const unit = t && b && a ? t.priceCents + b.surchargeCents + a.surchargeCents : null;
  const unchanged =
    draft.thicknessId === line.thicknessId &&
    draft.bodyColorId === line.bodyColorId &&
    draft.accessoryColorId === line.accessoryColorId;

  return (
    <div className="flex flex-col gap-4 rounded-sm border border-hairline bg-white/[0.03] p-3">
      <ThicknessPicker
        options={thicknesses}
        value={draft.thicknessId}
        onChange={(id) => onDraft({ ...draft, thicknessId: id })}
      />
      <ColorPicker
        label="لون الجسم"
        options={bodies}
        value={draft.bodyColorId}
        onChange={(id) => onDraft({ ...draft, bodyColorId: id })}
      />
      <ColorPicker
        label="لون الكماليات"
        options={accs}
        value={draft.accessoryColorId}
        onChange={(id) => onDraft({ ...draft, accessoryColorId: id })}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">
          سعر القطعة قبل أي خصم:{' '}
          <strong className="tabular text-ink">{unit === null ? '—' : formatEGP(unit)}</strong>
        </p>
        <div className="flex gap-2">
          {canCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="h-10 rounded-sm px-4 text-sm text-ink-muted hover:bg-white/5 hover:text-ink"
            >
              إلغاء
            </button>
          ) : null}
          <button
            type="button"
            disabled={saving || unit === null || (unchanged && canCancel)}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(draft);
              } finally {
                setSaving(false);
              }
            }}
            className="metal-blue h-10 rounded-sm px-5 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? 'بنحفظ...' : 'احفظ التعديل'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]" aria-busy="true" aria-label="بنحمّل السلة">
      <div className="flex flex-col gap-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-44 w-full rounded-md" />
        ))}
      </div>
      <Skeleton className="h-80 w-full rounded-md" />
    </div>
  );
}
