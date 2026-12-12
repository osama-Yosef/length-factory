// T087 — Builds the factory screen for the web (lib/main_factory.dart) and deploys it to
// the Firebase Hosting target `factory`. App Check needs the reCAPTCHA Enterprise site key
// at build time; without it every callable would be rejected, so the script stops.
//   PowerShell:  $env:RECAPTCHA_SITE_KEY = "..."; npm run deploy:factory
import { spawnSync } from 'node:child_process';

const siteKey = process.env.RECAPTCHA_SITE_KEY?.trim();
if (!siteKey) {
  console.error('RECAPTCHA_SITE_KEY مش متحدد. شوف docs/security-setup.md → reCAPTCHA Enterprise.');
  process.exit(1);
}

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('flutter', ['build', 'web', '-t', 'lib/main_factory.dart', '--release', `--dart-define=RECAPTCHA_SITE_KEY=${siteKey}`]);
run('firebase', ['deploy', '--only', 'hosting:factory', '--project', 'length-factory']);
