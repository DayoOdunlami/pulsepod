// Packs the built app into the zip that phones download, plus the note telling them it exists.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';
import { VERSION } from '../vite.config.js';
const files = {};
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files[relative('dist', p).replaceAll('\\', '/')] = readFileSync(p); } })('dist');
const zip = zipSync(files), name = `lumo-${VERSION}.zip`;
const { notes, nativeVersion } = JSON.parse(readFileSync('release.json'));
writeFileSync(join('dist', name), zip);
writeFileSync('dist/update.json', JSON.stringify({ version: VERSION, nativeVersion, notes, file: name, checksum: createHash('sha256').update(zip).digest('hex') }));
console.log('released', VERSION, zip.length);
