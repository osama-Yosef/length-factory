import { defineConfig } from 'vitest/config';

// Three test projects:
//  - unit:        pure logic, no emulator
//  - integration: callables/triggers against the Auth + Firestore emulators
//  - rules:       firestore.rules against the Firestore emulator
export default defineConfig({
  test: {
    // Integration and rules tests share one emulator and wipe it between tests, so test
    // files must never run in parallel. (A per-project fileParallelism is ignored.)
    fileParallelism: false,
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' } },
      {
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts', 'test/scripts/**/*.test.ts'],
          environment: 'node',
          fileParallelism: false,
          testTimeout: 20000,
        },
      },
      {
        test: {
          name: 'rules',
          include: ['test/rules/**/*.test.ts'],
          environment: 'node',
          fileParallelism: false,
          testTimeout: 20000,
        },
      },
    ],
  },
});
