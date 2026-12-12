/**
 * Money formatting for display. Amounts are integer cents.
 *   formatEGP(125000)                      → "1,250.00 ج.م"
 *   formatEGP(125000, { arabicDigits: true }) → "١٬٢٥٠٫٠٠ ج.م"
 */
export function formatEGP(cents: number, opts: { arabicDigits?: boolean } = {}): string {
  const value = new Intl.NumberFormat(opts.arabicDigits ? 'ar-EG' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${value} ج.م`;
}

/** "+15 ج" style chip for a color surcharge (FR-009a). Returns null for 0. */
export function formatSurcharge(cents: number): string | null {
  if (cents <= 0) return null;
  const pounds = cents / 100;
  const shown = Number.isInteger(pounds) ? String(pounds) : pounds.toFixed(2);
  return `+${shown} ج`;
}
