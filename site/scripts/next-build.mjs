/**
 * Runs `next build` with an App Check token for the build-time Firestore reads.
 *
 * The debug token (`APP_CHECK_DEBUG_TOKEN`, a Pages build secret) is swapped for a
 * short-lived App Check token here, before Next starts: a POST inside page generation
 * would make the static routes dynamic and fail the export. Next only ever sees the
 * short-lived token (`APP_CHECK_BUILD_TOKEN`), never the debug token itself.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const env = { ...process.env };
const debugToken = env.APP_CHECK_DEBUG_TOKEN;
delete env.APP_CHECK_DEBUG_TOKEN;
delete env.APP_CHECK_BUILD_TOKEN;

if (debugToken && env.NEXT_PUBLIC_USE_EMULATORS !== 'true') {
  const project = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = env.NEXT_PUBLIC_FIREBASE_APP_ID;
  const apiKey = env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!project || !appId || !apiKey) {
    console.error('APP_CHECK_DEBUG_TOKEN is set but a NEXT_PUBLIC_FIREBASE_* value is missing.');
    process.exit(1);
  }
  const res = await fetch(
    `https://firebaseappcheck.googleapis.com/v1/projects/${project}/apps/${appId}:exchangeDebugToken?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ debugToken }),
    },
  );
  if (!res.ok) {
    console.error(
      `App Check debug token exchange failed: ${res.status}. ` +
        `Register this exact token on the web app ${appId} (App Check → Apps → ⋮ → Manage debug tokens).`,
    );
    process.exit(1);
  }
  env.APP_CHECK_BUILD_TOKEN = (await res.json()).token;
  console.log('App Check: build token ready.');
} else {
  console.log('App Check: no APP_CHECK_DEBUG_TOKEN, build reads go without a token.');
}

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const child = spawn(process.execPath, [nextBin, 'build'], { env, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
