#!/usr/bin/env node
// Prepare a picture for a story: node scripts/add-image.mjs <file> <name>
// Writes public/media/<name>-{480,800,1200,1600}.webp + <name>-og.jpg (1200x630 social card)
// and records its size in public/media/index.json. Use <name> as `cover:` or in ![alt](name "caption").
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const [file, name] = process.argv.slice(2);
if (!file || !/^[a-z0-9-]+$/.test(name || '')) { console.error('Usage: node scripts/add-image.mjs <file> <name-with-dashes>'); process.exit(1); }
const dir = path.join(import.meta.dirname, '../public/media');
const img = sharp(file).rotate();
const { width, height, autoOrient } = await img.metadata();
const w = autoOrient?.width || width, h = autoOrient?.height || height;
const widths = [480, 800, 1200, 1600].filter((x, i) => !i || x <= w);
for (const x of widths) await img.clone().resize({ width: x, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(dir, `${name}-${x}.webp`));
await img.clone().resize(1200, 630, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(dir, `${name}-og.jpg`));
const idx = path.join(dir, 'index.json');
const all = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, 'utf8')) : {};
all[name] = { width: w, height: h, widths };
fs.writeFileSync(idx, JSON.stringify(all, null, 1));
console.log('ok', name, `${w}x${h}`, widths.join('/'));
