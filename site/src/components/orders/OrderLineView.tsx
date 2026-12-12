import { formatEGP } from '@lf/shared';
import Image from 'next/image';

import type { OrderColor, OrderLine } from '@/lib/orders';

function Swatch({ color, label }: { color: OrderColor; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="size-3.5 shrink-0 rounded-full border border-white/30"
        style={{ backgroundColor: color.hex }}
      />
      <span className="text-ink-muted">{label}:</span> {color.name}
    </span>
  );
}

/** Thumbnail with the two chosen colours as dots on it (the photo may be the base model). */
function Thumb({ line }: { line: OrderLine }) {
  return (
    <div className="relative size-20 shrink-0 overflow-hidden rounded-[12px] bg-graphite-800">
      {line.imagePublicId ? (
        <Image src={line.imagePublicId} alt="" fill sizes="80px" className="object-contain p-1" />
      ) : (
        <span aria-hidden className="grid size-full place-items-center text-2xl">
          🧰
        </span>
      )}
      {line.bodyColor && line.accessoryColor ? (
        <span
          aria-hidden
          className="absolute bottom-1 start-1 flex -space-x-1.5 rtl:space-x-reverse"
        >
          <span
            className="size-4 rounded-full border-2 border-graphite-900"
            style={{ backgroundColor: line.bodyColor.hex }}
          />
          <span
            className="size-4 rounded-full border-2 border-graphite-900"
            style={{ backgroundColor: line.accessoryColor.hex }}
          />
        </span>
      ) : null}
    </div>
  );
}

export function OrderLineView({ line }: { line: OrderLine }) {
  return (
    <li className="flex gap-4 py-4">
      <Thumb line={line} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="font-bold">
            {line.kind === 'bundle' ? '🎁 ' : ''}
            {line.modelName}
            {line.thickness ? (
              <span className="font-normal text-ink-muted"> · {line.thickness.label}</span>
            ) : null}
          </p>
          <p className="tabular font-bold">{formatEGP(line.lineTotalCents)}</p>
        </div>
        <p className="mt-1 text-sm text-ink-muted tabular">
          {line.quantity} × {formatEGP(line.unitPriceCents)}
          {line.discountCents > 0 ? (
            <span className="text-success"> · خصم {formatEGP(line.discountCents)}</span>
          ) : null}
        </p>
        {line.bodyColor && line.accessoryColor ? (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Swatch color={line.bodyColor} label="الجسم" />
            <Swatch color={line.accessoryColor} label="الكماليات" />
          </p>
        ) : null}
        {line.bundleItems?.length ? (
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {line.bundleItems.map((item, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {item.quantity} × {item.modelName} · {item.thickness.label}
                </span>
                <Swatch color={item.bodyColor} label="الجسم" />
                <Swatch color={item.accessoryColor} label="الكماليات" />
              </li>
            ))}
          </ul>
        ) : null}
        {line.note ? (
          <p className="mt-2 text-sm text-brand-blue-light">ملاحظة: {line.note}</p>
        ) : null}
      </div>
    </li>
  );
}
