/**
 * Order lifecycle (data-model.md → OrderStatus) and production steps (FR-038).
 */
export const ORDER_STATUSES = [
  'awaiting_approval',
  'rejected',
  'in_production',
  'ready',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  awaiting_approval: ['in_production', 'rejected', 'cancelled'],
  in_production: ['ready', 'cancelled'],
  // `in_production` only through undoing the paint step within 5 minutes (FR-039).
  ready: ['delivered', 'cancelled', 'in_production'],
  rejected: [],
  delivered: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Statuses in which an order has been charged to the customer's account. */
export const CHARGED_STATUSES: readonly OrderStatus[] = ['in_production', 'ready', 'delivered'];

export const PRODUCTION_STEPS = ['cut', 'weld', 'paint'] as const;
export type ProductionStep = (typeof PRODUCTION_STEPS)[number];

/** Field on `production` that records each step. */
export const STEP_FIELD = {
  cut: 'cutAt',
  weld: 'weldedAt',
  paint: 'paintedAt',
} as const satisfies Record<ProductionStep, string>;

export const STEP_BY_FIELD = {
  cut: 'cutBy',
  weld: 'weldedBy',
  paint: 'paintedBy',
} as const satisfies Record<ProductionStep, string>;

/** Undo window for the last recorded step (FR-039). */
export const UNDO_WINDOW_MS = 5 * 60 * 1000;

/** Any truthy value (timestamp/number) means the step is done. */
export interface ProductionProgress {
  cutAt?: unknown;
  weldedAt?: unknown;
  paintedAt?: unknown;
}

const isDone = (p: ProductionProgress, step: ProductionStep) =>
  p[STEP_FIELD[step]] !== undefined && p[STEP_FIELD[step]] !== null;

export function nextProductionStep(p: ProductionProgress): ProductionStep | null {
  return PRODUCTION_STEPS.find((step) => !isDone(p, step)) ?? null;
}

/** A step can be recorded only when it is exactly the next one. */
export function canAdvanceStep(p: ProductionProgress, step: ProductionStep): boolean {
  return nextProductionStep(p) === step;
}

export type ProductionStage = 'cutting' | 'welding' | 'painting' | 'done';

export function productionStage(p: ProductionProgress): ProductionStage {
  switch (nextProductionStep(p)) {
    case 'cut':
      return 'cutting';
    case 'weld':
      return 'welding';
    case 'paint':
      return 'painting';
    default:
      return 'done';
  }
}

/** Arabic label the customer sees (data-model.md → "اللي بيظهر للعميل"). */
export function customerStatusLabel(order: {
  status: OrderStatus;
  production: ProductionProgress;
}): string {
  switch (order.status) {
    case 'awaiting_approval':
      return 'بانتظار موافقة المصنع';
    case 'in_production':
      switch (productionStage(order.production)) {
        case 'cutting':
          return 'مستلم، في التقطيع';
        case 'welding':
          return 'في اللحام';
        case 'painting':
          return 'في الرش';
        default:
          return 'جاهز للتسليم';
      }
    case 'ready':
      return 'جاهز للتسليم';
    case 'delivered':
      return 'اتسلم';
    case 'rejected':
      return 'مرفوض';
    case 'cancelled':
      return 'ملغي';
  }
}
