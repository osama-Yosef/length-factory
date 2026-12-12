'use client';

/**
 * T048 — Image loader registered in next.config.ts (`images.loaderFile`).
 *   publicId "length_factory/models/m1/base-…" → Cloudinary URL, auto format + quality,
 *   resized server-side to the requested width.
 *   publicId "local/…" → /demo/….svg (emulator seed images, no Cloudinary account needed).
 */
const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? 'dytgdp642';

export function cloudinaryUrl(publicId: string, width: number, quality?: number): string {
  if (publicId.startsWith('local/')) return `/demo/${publicId.slice('local/'.length)}.svg`;
  const q = quality ? `q_${quality}` : 'q_auto';
  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/f_auto,${q},c_limit,w_${width}/${publicId}`;
}

export default function cloudinaryLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  return cloudinaryUrl(src, width, quality);
}
