'use client';

import { formatEGP } from '@lf/shared';
import Link from 'next/link';
import { useState } from 'react';

import type { CatalogModel } from '@/lib/catalog-shape';
import type { ModelDeal } from '@/lib/offers-logic';

import { ModelPreview } from './ModelPreview';

/** Catalog card: hovering a swatch recolours the thumbnail (a taste of the configurator). */
export function ModelCard({
  model,
  priority = false,
  deal,
}: {
  model: CatalogModel;
  priority?: boolean;
  deal?: ModelDeal;
}) {
  const [bodyIndex, setBodyIndex] = useState(0);
  const body = model.bodyColors[bodyIndex] ?? model.bodyColors[0]!;
  const accessory = model.accessoryColors[0]!;

  return (
    <article className="group glass relative flex h-full flex-col overflow-hidden rounded-md transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgb(29_78_216/0.6)]">
      <div className="bg-[radial-gradient(ellipse_at_50%_30%,#262c36_0%,#12151a_70%)] p-4">
        <ModelPreview
          modelName={model.name}
          baseImage={model.baseImage}
          bodyMask={model.bodyMask}
          accessoryMask={model.accessoryMask}
          comboImages={model.comboImages}
          bodyColor={body}
          accessoryColor={accessory}
          width={640}
          priority={priority}
        />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-brand-orange">{model.type}</p>
          {deal ? (
            <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">
              {deal.title}
            </span>
          ) : null}
        </div>
        <h3 className="font-display text-xl font-bold">
          <Link href={`/models/${model.slug}`} className="after:absolute after:inset-0">
            {model.name}
          </Link>
        </h3>
        <div className="relative z-10 flex gap-1.5" aria-label="ألوان الجسم المتاحة">
          {model.bodyColors.slice(0, 8).map((c, i) => (
            <button
              key={c.id}
              type="button"
              aria-label={`شوف لون ${c.name}`}
              onMouseEnter={() => setBodyIndex(i)}
              onFocus={() => setBodyIndex(i)}
              onClick={() => setBodyIndex(i)}
              className={`size-5 rounded-full border transition-transform hover:scale-125 ${i === bodyIndex ? 'border-white' : 'border-white/20'}`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between pt-2 text-sm">
          <span className="text-ink-muted">
            {model.thicknesses.length} تخانات ·{' '}
            {model.bodyColors.length * model.accessoryColors.length} تركيبة لون
          </span>
          {deal ? (
            <span className="flex items-baseline gap-1.5">
              <s className="tabular text-xs text-ink-faint">{formatEGP(model.fromPriceCents)}</s>
              <span className="tabular font-bold text-success">
                من {formatEGP(deal.finalCents)}
              </span>
            </span>
          ) : (
            <span className="tabular font-bold">من {formatEGP(model.fromPriceCents)}</span>
          )}
        </div>
      </div>
    </article>
  );
}
