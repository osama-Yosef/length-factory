'use client';

/**
 * T066 — Live colour preview (contracts/website-ui.md → ModelPreview).
 *
 *   <img base> + body tint  (hex, mask-image: bodyMask,      mix-blend-mode: multiply)
 *              + acc. tint  (hex, mask-image: accessoryMask, mix-blend-mode: multiply)
 *
 * Changing a colour fades the tint (400ms) with a soft pulse. When the factory uploaded a
 * real photo of that exact combination (`comboImages["body__accessory"]`) it crossfades in
 * (350ms). Reduced motion: colours switch instantly. No mask support: swatches instead.
 */
import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';

import { useReducedMotionSafe } from '@/components/motion';
import { cloudinaryUrl } from '@/lib/cloudinary';
import { cn } from '@/lib/cn';

export interface PreviewImage {
  publicId: string;
  width: number;
  height: number;
}

export interface PreviewColor {
  id: string;
  name: string;
  hex: string;
}

export interface ModelPreviewProps {
  modelName: string;
  baseImage: PreviewImage;
  bodyMask: PreviewImage;
  accessoryMask: PreviewImage;
  comboImages?: Record<string, PreviewImage>;
  bodyColor: PreviewColor;
  accessoryColor: PreviewColor;
  /** rendered width hint for the image CDN */
  width?: number;
  priority?: boolean;
  className?: string;
}

const noop = () => () => {};
const masksSupported = () =>
  CSS.supports('mask-image', 'url("x.png")') || CSS.supports('-webkit-mask-image', 'url("x.png")');

/** Server and first paint assume support (true for every current browser), then check. */
function useMaskSupport(): boolean {
  return useSyncExternalStore(noop, masksSupported, () => true);
}

export function previewAlt(modelName: string, body: PreviewColor, accessory: PreviewColor): string {
  return `${modelName} — جسم ${body.name} وكماليات ${accessory.name}`;
}

export function ModelPreview({
  modelName,
  baseImage,
  bodyMask,
  accessoryMask,
  comboImages = {},
  bodyColor,
  accessoryColor,
  width = 1200,
  priority = false,
  className,
}: ModelPreviewProps) {
  const { reduce } = useReducedMotionSafe();
  const supportsMask = useMaskSupport();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const first = useRef(true);

  const combo = comboImages[`${bodyColor.id}__${accessoryColor.id}`];

  // Soft pulse on every colour change (not on first render, not with reduced motion).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduce || !scope.current) return;
    void animate(scope.current, { scale: [1, 1.015, 1] }, { duration: 0.45, ease: 'easeOut' });
  }, [bodyColor.hex, accessoryColor.hex, reduce, animate, scope]);

  const tint = (hex: string, mask: PreviewImage): CSSProperties => {
    const url = `url("${cloudinaryUrl(mask.publicId, width)}")`;
    return {
      backgroundColor: hex,
      maskImage: url,
      WebkitMaskImage: url,
      maskSize: '100% 100%',
      WebkitMaskSize: '100% 100%',
      maskRepeat: 'no-repeat',
      WebkitMaskRepeat: 'no-repeat',
      mixBlendMode: 'multiply',
      transition: reduce ? 'none' : 'background-color 400ms ease-out',
    };
  };

  return (
    <div
      role="img"
      aria-label={previewAlt(modelName, bodyColor, accessoryColor)}
      className={cn('relative isolate overflow-hidden', className)}
      style={{ aspectRatio: `${baseImage.width} / ${baseImage.height}` }}
    >
      <div ref={scope} className="absolute inset-0 will-change-transform">
        {/* eslint-disable-next-line @next/next/no-img-element -- layered compositing needs plain <img> */}
        <img
          src={cloudinaryUrl(baseImage.publicId, width)}
          alt=""
          width={baseImage.width}
          height={baseImage.height}
          fetchPriority={priority ? 'high' : 'auto'}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className="absolute inset-0 size-full select-none object-contain"
        />
        {supportsMask ? (
          <>
            <div aria-hidden className="absolute inset-0" style={tint(bodyColor.hex, bodyMask)} />
            <div
              aria-hidden
              className="absolute inset-0"
              style={tint(accessoryColor.hex, accessoryMask)}
            />
          </>
        ) : null}

        <AnimatePresence initial={false}>
          {combo ? (
            <motion.img
              key={combo.publicId}
              src={cloudinaryUrl(combo.publicId, width)}
              alt=""
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="absolute inset-0 size-full object-contain"
              draggable={false}
            />
          ) : null}
        </AnimatePresence>
      </div>

      {!supportsMask ? (
        <div className="glass absolute bottom-3 start-3 flex items-center gap-3 rounded-sm px-3 py-2 text-xs">
          <Swatch color={bodyColor} label="الجسم" />
          <Swatch color={accessoryColor} label="الكماليات" />
        </div>
      ) : null}
    </div>
  );
}

function Swatch({ color, label }: { color: PreviewColor; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden
        className="size-4 rounded-full border border-white/30"
        style={{ backgroundColor: color.hex }}
      />
      {label}: {color.name}
    </span>
  );
}
