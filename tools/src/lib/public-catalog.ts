/**
 * T144 — publicCatalog/current, the website's one-read catalog, built the way the admin
 * app's CatalogPublisher writes it: published models and live offers, ids inline, dates as
 * millis. Used by the emulator seed and by the v2 migration (so the live site has a
 * catalog before the first save in the admin app).
 */
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';

const plain = (id: string, d: Record<string, unknown>) => {
  const out: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(d)) {
    if (k === 'createdAt' || k === 'updatedAt' || k === 'invalidReason') continue;
    out[k] = v instanceof Timestamp ? v.toMillis() : v;
  }
  return out;
};

export async function buildPublicCatalog(db: Firestore, now = Date.now()) {
  const models = await db.collection('models').where('status', '==', 'published').get();
  const offers = await db.collection('offers').where('isActive', '==', true).get();
  return {
    models: models.docs
      .map((d) => plain(d.id, d.data()))
      .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)),
    offers: offers.docs.map((d) => plain(d.id, d.data())).filter((o) => Number(o.endsAt) > now),
  };
}

export async function publishPublicCatalog(db: Firestore): Promise<{ models: number; offers: number }> {
  const catalog = await buildPublicCatalog(db);
  await db.doc('publicCatalog/current').set({ ...catalog, updatedAt: FieldValue.serverTimestamp() });
  return { models: catalog.models.length, offers: catalog.offers.length };
}
