/**
 * Arabic messages for every error `reason` (contracts/callable-functions.md).
 * One copy for Cloud Functions and the website, so the customer sees the same wording.
 * Messages are deliberately generic: they never reveal whether an email exists,
 * internal state or technical details (FR-048).
 */
export const ERROR_REASONS = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'ACCOUNT_SUSPENDED',
  'INVALID_INPUT',
  'RATE_LIMITED',
  'NOT_FOUND',
  'OPTION_UNAVAILABLE',
  'OFFER_EXPIRED',
  'PRICE_CHANGED',
  'INVALID_TRANSITION',
  'STEP_OUT_OF_ORDER',
  'UNDO_WINDOW_EXPIRED',
  'WEAK_PASSWORD',
  'BREACHED_PASSWORD',
  'EMAIL_IN_USE_OR_INVALID',
] as const;
export type ErrorReason = (typeof ERROR_REASONS)[number];

export const ERROR_MESSAGES_AR: Record<ErrorReason | 'INTERNAL' | 'NETWORK', string> = {
  UNAUTHENTICATED: 'لازم تسجّل دخول الأول.',
  FORBIDDEN: 'مش مسموح لك بالعملية دي.',
  ACCOUNT_SUSPENDED: 'الحساب موقوف. تواصل مع المصنع.',
  INVALID_INPUT: 'البيانات المدخلة مش صحيحة.',
  RATE_LIMITED: 'محاولات كتير. استنى شوية وجرّب تاني.',
  NOT_FOUND: 'العنصر المطلوب مش موجود.',
  OPTION_UNAVAILABLE: 'اختيار من اختياراتك مابقاش متاح.',
  OFFER_EXPIRED: 'العرض ده خلص.',
  PRICE_CHANGED: 'الأسعار اتغيّرت. راجع السلة قبل التأكيد.',
  INVALID_TRANSITION: 'الحالة الحالية للطلب مابتسمحش بالخطوة دي.',
  STEP_OUT_OF_ORDER: 'لازم المرحلة اللي قبلها تخلص الأول.',
  UNDO_WINDOW_EXPIRED: 'فاتت فترة التراجع.',
  WEAK_PASSWORD: 'كلمة المرور ضعيفة. استخدم 8 حروف على الأقل.',
  BREACHED_PASSWORD: 'كلمة المرور دي ظهرت في تسريبات قبل كده. اختار واحدة تانية.',
  EMAIL_IN_USE_OR_INVALID: 'مش قادرين نعمل الحساب بالبيانات دي.',
  INTERNAL: 'حصلت مشكلة. جرّب تاني بعد شوية.',
  NETWORK: 'مفيش اتصال بالإنترنت. اتأكد من النت وجرّب تاني.',
};

export function isErrorReason(value: unknown): value is ErrorReason {
  return typeof value === 'string' && (ERROR_REASONS as readonly string[]).includes(value);
}
