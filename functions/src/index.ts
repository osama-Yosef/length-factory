// Cloud Functions entry point. Every callable, trigger and scheduled job is
// exported from here as it is implemented (see specs/001-customer-website-orders/tasks.md).
import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { onProductionStatsWrite } from './triggers/onProductionStatsWrite.js';
export { getUploadSignature } from './callables/admin/getUploadSignature.js';
export { registerCustomer } from './callables/customer/registerCustomer.js';
export { placeOrder } from './callables/customer/placeOrder.js';
export { approveOrder } from './callables/admin/approveOrder.js';
export { rejectOrder } from './callables/admin/rejectOrder.js';
export { advanceProductionStep } from './callables/worker/advanceProductionStep.js';
export { undoProductionStep } from './callables/worker/undoProductionStep.js';
export { setWorkerNote } from './callables/worker/setWorkerNote.js';
export { recordPayment } from './callables/admin/recordPayment.js';
export { signOutEverywhere } from './callables/customer/signOutEverywhere.js';
export { expireInactiveSessions } from './scheduled/expireInactiveSessions.js';
export { onModelWrite } from './triggers/onModelWrite.js';
export { onOfferWrite } from './triggers/onOfferWrite.js';
export { expireOffers } from './scheduled/expireOffers.js';
export { adjustBalance } from './callables/admin/adjustBalance.js';
export { setCustomerActive } from './callables/admin/setCustomerActive.js';
export { setCustomerVerified } from './callables/admin/setCustomerVerified.js';
export { beforeUserSignedIn } from './triggers/beforeUserSignedIn.js';
export { onAuthFailure } from './triggers/onAuthFailure.js';
export { cancelOrder } from './callables/admin/cancelOrder.js';
export { markDelivered } from './callables/admin/markDelivered.js';
