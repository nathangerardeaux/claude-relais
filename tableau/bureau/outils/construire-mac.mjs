// Builds the Mac app on macOS: dist/Relais-<version>-mac.dmg (universal) and dist/mac-universal/Relais.app.
//   npm run construire:mac
// Never publishes anything. depot.json records NO repo path: the app reads the catalogue embedded in it
// (the build machine's checkout, e.g. a GitHub Actions runner, does not exist on the users' Macs).
import fs from 'node:fs';
import path from 'node:path';
import { bureau } from './caches.mjs';
import { construire } from './construire.mjs';

if (process.platform !== 'darwin') {
  console.error("La version Mac se construit sur macOS (GitHub Actions : workflow « Appli Mac »). Sur Windows : npm run construire.");
  process.exit(1);
}
const code = await construire(['--mac', 'dmg', '--universal', '--config', 'outils/config-mac.cjs', '--publish', 'never'], undefined, { depot: null });
if (code === 0) {
  const version = JSON.parse(fs.readFileSync(path.join(bureau, 'package.json'), 'utf8')).version;
  console.log(`\nConstruit : ${path.join(bureau, 'dist', 'mac-universal', 'Relais.app')}`);
  console.log(`Image disque : ${path.join(bureau, 'dist', `Relais-${version}-mac.dmg`)}`);
}
process.exit(code);
