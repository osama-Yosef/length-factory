/**
 * Domain error codes shared by the website and Cloud Functions.
 * The Functions layer maps these 1:1 onto the `reason` of an HttpsError
 * (see specs/001-customer-website-orders/contracts/callable-functions.md).
 */
export type DomainReason =
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'OPTION_UNAVAILABLE'
  | 'OFFER_EXPIRED'
  | 'INVALID_TRANSITION'
  | 'STEP_OUT_OF_ORDER';

export class DomainError extends Error {
  readonly reason: DomainReason;

  constructor(reason: DomainReason, message?: string) {
    super(message ?? reason);
    this.name = 'DomainError';
    this.reason = reason;
  }
}
