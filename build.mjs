// Entwicklungswerkzeug: bündelt src/engine3d.js (Three.js r187) zu vendor/engine3d.js
// und erzeugt vendor/auer-preise.js aus der mitgelieferten CSV. Für das Hosting nicht nötig.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('vendor', { recursive: true });
await build({ entryPoints: ['src/engine3d.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', outfile: 'vendor/engine3d.js', legalComments: 'eof' });
const csv = readFileSync('data/auer_eurobehaelter_einzelpreise_2026-12-18.csv', 'utf8');
writeFileSync('vendor/auer-preise.js', '// Generiert aus data/auer_eurobehaelter_einzelpreise_2026-12-18.csv\nwindow.AUER_CSV = ' + JSON.stringify(csv) + ';\n');

// Auslieferungsordner dist/ mit nur den Dateien, die die App zur Laufzeit braucht (z. B. für Netlify).
import { rmSync, cpSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
for (const f of ['index.html', 'style.css', 'app.js', 'vendor', 'fonts']) cpSync(f, 'dist/' + f, { recursive: true });
console.log('dist/ erstellt');
