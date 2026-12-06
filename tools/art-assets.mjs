// Build a pinned offline art package. Original URLs/source pages remain in the manifest.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
const root = path.resolve(import.meta.dirname, '..');
const manifest = path.join(root, 'extras/art/catalog.json');
const entries = JSON.parse(await fs.readFile(manifest, 'utf8'));
const cache = path.join(root, '.build/art-cache');
await fs.mkdir(cache, { recursive: true });
let updated = false;
let localCount = 0;
for (const item of entries) {
  if (item.remote && !item.offlineImage) continue;
  localCount++;
  const filename = path.basename(item.offlineImage || item.image);
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(filename)) throw new Error('Invalid art filename');
  const target = path.join(cache, filename);
  let bytes = await fs.readFile(target).catch(() => null);
  if (bytes && item.sha256 && createHash('sha256').update(bytes).digest('hex') !== item.sha256)
    bytes = null;
  if (!bytes) {
    const url = new URL(item.imageSource);
    if (url.protocol !== 'https:') throw new Error('Artwork must use HTTPS');
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Artwork ${item.id}: HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 12 * 1024 * 1024) {
        await reader.cancel();
        throw new Error('Artwork too large');
      }
      chunks.push(value);
    }
    bytes = Buffer.concat(chunks);
    const metadata = await sharp(bytes, { limitInputPixels: 40000000 }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format))
      throw new Error('Invalid artwork image');
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (item.sha256 && hash !== item.sha256)
      throw new Error(`Artwork checksum changed: ${item.id}`);
    if (!item.sha256) {
      item.sha256 = hash;
      updated = true;
    }
    await fs.writeFile(target, bytes);
    console.log(`Cached ${item.title}`);
  }
}
if (updated) await fs.writeFile(manifest, JSON.stringify(entries, null, 2) + '\n');
console.log(`Offline art ready: ${localCount} images; other catalog images load on demand`);
