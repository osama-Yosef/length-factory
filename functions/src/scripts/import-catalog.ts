/**
 * T020 — Catalog import (MVP catalog source until the admin app's catalog editor ships, US5).
 *
 * Usage:
 *   # against the emulator
 *   $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; npm run import-catalog -w functions -- ./catalog.json --project demo-length-factory
 *   # against production (uses Application Default Credentials: `gcloud auth application-default login`)
 *   npm run import-catalog -w functions -- ./catalog.json --project length-factory
 *
 * File format: JSON array of models. Each item = { "id": "<modelId>", ...ModelDoc } where ModelDoc
 * follows packages/shared ModelDocSchema (prices in integer cents). `status` defaults to "published".
 * Every model is validated before anything is written; one invalid model aborts the whole import.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { IdSchema, ModelDocSchema } from '@lf/shared';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { z } from 'zod';

const ImportItemSchema = z.looseObject({ id: IdSchema });

function parseArgs(argv: string[]): { file: string; projectId: string; dryRun: boolean } {
  const file = argv.find((a) => !a.startsWith('--'));
  const projectIdx = argv.indexOf('--project');
  const projectId = projectIdx >= 0 ? argv[projectIdx + 1] : undefined;
  if (!file || !projectId) {
    throw new Error('Usage: import-catalog <catalog.json> --project <projectId> [--dry-run]');
  }
  return { file: resolve(file), projectId, dryRun: argv.includes('--dry-run') };
}

async function main(): Promise<void> {
  const { file, projectId, dryRun } = parseArgs(process.argv.slice(2));
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('Catalog file must be a JSON array of models');

  const models = raw.map((item, i) => {
    const { id, ...rest } = ImportItemSchema.parse(item);
    const parsed = ModelDocSchema.safeParse({ status: 'published', sortOrder: i, ...rest });
    if (!parsed.success) {
      throw new Error(`Model #${i} (${id}) is invalid:\n${z.prettifyError(parsed.error)}`);
    }
    return { id, data: { ...parsed.data, nameLower: parsed.data.name.toLowerCase() } };
  });

  const slugs = new Set<string>();
  for (const m of models) {
    if (slugs.has(m.data.slug)) throw new Error(`Duplicate slug "${m.data.slug}"`);
    slugs.add(m.data.slug);
  }

  console.log(`Validated ${models.length} model(s) for project ${projectId}.`);
  if (dryRun) {
    console.log('Dry run: nothing written.');
    return;
  }

  initializeApp({ projectId });
  const db = getFirestore();
  const batch = db.batch();
  for (const m of models) {
    const ref = db.collection('models').doc(m.id);
    const existing = await ref.get();
    batch.set(
      ref,
      {
        ...m.data,
        updatedAt: FieldValue.serverTimestamp(),
        ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: false },
    );
  }
  await batch.commit();
  console.log(`Imported ${models.length} model(s).`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
