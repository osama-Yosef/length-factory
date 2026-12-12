/**
 * CLI for the v1 → v2 migration (T025). Always run a dry run first and review the report.
 *
 *   npm run migrate-v2 -w functions -- --project length-factory --dry-run
 *   npm run migrate-v2 -w functions -- --project length-factory            # refuses if mismatches
 *   npm run migrate-v2 -w functions -- --project length-factory --reconcile  # owner approved the report
 *
 * Writes migration-report.json in the current directory (git-ignored).
 */
import { writeFileSync } from 'node:fs';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { migrateV2 } from '../migration/migrateV2.js';

const args = process.argv.slice(2);
const projectIdx = args.indexOf('--project');
const projectId = projectIdx >= 0 ? args[projectIdx + 1] : undefined;
if (!projectId) {
  console.error('Usage: migrate-v2 --project <projectId> [--dry-run] [--reconcile]');
  process.exit(1);
}

initializeApp({ projectId });
const report = await migrateV2(getFirestore(), {
  dryRun: args.includes('--dry-run'),
  reconcile: args.includes('--reconcile'),
});

writeFileSync('migration-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, mismatches: report.mismatches.length }, null, 2));

if (report.aborted) {
  console.error(
    `\nABORTED: ${report.mismatches.length} customer balance(s) do not match their history.\n` +
      'Review migration-report.json, then re-run with --reconcile to record adjustment entries.',
  );
  process.exit(2);
}
