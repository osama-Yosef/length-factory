'use client';

/** Home hero: the product slowly cycles through colour combinations (paused with reduced motion). */
import { useEffect, useState } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import type { CatalogModel } from '@/lib/catalog-shape';

import { ModelPreview } from './ModelPreview';

export function HeroPreview({ model }: { model: CatalogModel }) {
  const { reduce } = useReducedMotionSafe();
  const combos = model.bodyColors.flatMap((body, i) => [
    { body, accessory: model.accessoryColors[i % model.accessoryColors.length]! },
  ]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduce || combos.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % combos.length), 2600);
    return () => window.clearInterval(id);
  }, [reduce, combos.length]);

  const { body, accessory } = combos[index] ?? combos[0]!;
  return (
    <div className="flex flex-col items-center gap-4">
      <ModelPreview
        modelName={model.name}
        baseImage={model.baseImage}
        bodyMask={model.bodyMask}
        accessoryMask={model.accessoryMask}
        comboImages={model.comboImages}
        bodyColor={body}
        accessoryColor={accessory}
        priority
        className="w-full drop-shadow-[0_40px_50px_var(--shadow-strong)]"
      />
      <p className="glass rounded-full px-4 py-1.5 text-sm text-ink-muted" aria-live="off">
        جسم <span className="text-ink">{body.name}</span> · كماليات{' '}
        <span className="text-ink">{accessory.name}</span>
      </p>
    </div>
  );
}
