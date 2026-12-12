'use client';

/**
 * T124 — The Firebase SDK (auth + Firestore, ~200 KB) is loaded after the page has
 * rendered, not with it: public pages paint and become interactive first, then the
 * session and the cart start. Pages that need Firebase right away (login, cart, orders)
 * import `./firebase` directly as before.
 */
type Loaded = {
  clients: ReturnType<typeof import('./firebase').firebase>;
  auth: typeof import('firebase/auth');
  store: typeof import('firebase/firestore');
  callFn: typeof import('./firebase').callFn;
};

let loading: Promise<Loaded> | undefined;

export function loadFirebase(): Promise<Loaded> {
  loading ??= Promise.all([
    import('./firebase'),
    import('firebase/auth'),
    import('firebase/firestore'),
  ]).then(([fb, auth, store]) => ({ clients: fb.firebase(), auth, store, callFn: fb.callFn }));
  return loading;
}
