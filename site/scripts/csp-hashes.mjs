/**
 * T142 — Run after `next build` (static export in out/):
 *  1. every HTML page gets a <meta> Content-Security-Policy with the SHA-256 hash of each
 *     of its inline <script> blocks, so no other inline script can run on it;
 *  2. out/_headers gets the baseline policy (frame-ancestors etc.) for every response,
 *     and `noindex` for the personal pages;
 *  3. Next's prefetch segments, written as nested folders (`__next.X/models/__PAGE__.txt`),
 *     are also written under the flat name the browser asks for
 *     (`__next.X.models.__PAGE__.txt`): a static host does no rewriting.
 * The policy text comes from src/lib/csp.ts (Node runs the TypeScript file directly).
 */
import { createHash } from 'node:crypto';
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCsp, PRIVATE_PREFIXES } from '../src/lib/csp.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
const base = {
  isDev: false,
  useEmulators: process.env.NEXT_PUBLIC_USE_EMULATORS === 'true',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
};

const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

export function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const m of html.matchAll(INLINE_SCRIPT)) {
    hashes.add(`sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}`);
  }
  return [...hashes];
}

export function withMetaCsp(html, csp) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp.replaceAll('"', '&quot;')}">`;
  // First thing in <head>: the policy must be in force before any script.
  return html.replace(/<head([^>]*)>/i, `<head$1>${meta}`);
}

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(p);
    else if (entry.name.endsWith('.html')) yield p;
  }
}

/** `models/__next.X/models/__PAGE__.txt` → `models/__next.X.models.__PAGE__.txt` */
export function flatSegmentName(relInsideSegmentDir) {
  return relInsideSegmentDir.split(/[\/]/).join('.');
}

async function* segmentFiles(dir, rel = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* segmentFiles(p, r);
    else yield { file: p, rel: r };
  }
}

async function flattenSegments(dir) {
  let n = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const p = path.join(dir, entry.name);
    if (entry.name.startsWith('__next.')) {
      for await (const { file, rel } of segmentFiles(p, entry.name)) {
        await copyFile(file, path.join(dir, flatSegmentName(rel)));
        n++;
      }
    } else if (entry.name !== '_next') {
      n += await flattenSegments(p);
    }
  }
  return n;
}

async function main() {
  let pages = 0;
  for await (const file of htmlFiles(root)) {
    const html = await readFile(file, 'utf8');
    if (html.includes('http-equiv="Content-Security-Policy"')) continue;
    const csp = buildCsp({ ...base, hashes: inlineScriptHashes(html), meta: true });
    await writeFile(file, withMetaCsp(html, csp));
    pages++;
  }

  const headersFile = path.join(root, '_headers');
  let headers = await readFile(headersFile, 'utf8');
  // Already done (the script was run twice on the same build): leave it.
  if (headers.includes('Content-Security-Policy:')) {
    console.log(`csp-hashes: ${pages} pages hashed, _headers already written`);
    console.log(`csp-hashes: ${await flattenSegments(root)} prefetch segments flattened`);
    return;
  }
  headers = headers.replace(
    /^\/\*\n/m,
    `/*\n  Content-Security-Policy: ${buildCsp(base)}\n`,
  );
  for (const p of PRIVATE_PREFIXES) {
    headers += `\n${p}*\n  X-Robots-Tag: noindex\n`;
  }
  await writeFile(headersFile, headers);
  const segments = await flattenSegments(root);
  console.log(`csp-hashes: ${pages} pages hashed, _headers written, ${segments} prefetch segments flattened`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main();
}
