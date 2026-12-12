import { defineConfig } from 'vitest/config';

// Spark plan: no Cloud Functions. Two projects, both against the Firestore emulator:
//  - rules:   firestore.rules (every client batch the app and the site send)
//  - scripts: the v2 migration
export default defineConfig({
  test: {
    // Tests share one emulator and wipe it between tests: never run files in parallel.
    fileParallelism: false,
    projects: [
      { test: { name: 'rules', include: ['test/rules/**/*.test.ts'], environment: 'node', fileParallelism: false, testTimeout: 20000 } },
      { test: { name: 'scripts', include: ['test/scripts/**/*.test.ts'], environment: 'node', fileParallelism: false, testTimeout: 20000 } },
    ],
  },
});
