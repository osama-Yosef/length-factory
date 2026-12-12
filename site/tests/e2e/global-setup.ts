/** Fails fast with a clear message when the emulators are not running. */
export default async function globalSetup() {
  for (const [name, url] of [
    ['Firestore', 'http://127.0.0.1:8080/'],
    ['Auth', 'http://127.0.0.1:9099/'],
    ['Functions', 'http://127.0.0.1:5001/'],
  ] as const) {
    try {
      await fetch(url);
    } catch {
      throw new Error(
        `${name} emulator is not running. Start it with "npm run emulators" (repo root), then "npm run seed".`,
      );
    }
  }
}
