import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
export async function packageArt(root, directory) {
  const catalog = JSON.parse(await fs.readFile(path.join(root, 'extras/art/catalog.json'), 'utf8'));
  const output = path.join(directory, 'art/images');
  await fs.mkdir(output, { recursive: true });
  await fs.mkdir(path.join(directory, 'art/thumbs'), { recursive: true });
  const runtime = [];
  for (const item of catalog) {
    if (item.remote && !item.offlineImage) {
      runtime.push({ ...item });
      continue;
    }
    const filename = path.basename(item.offlineImage || item.image);
    if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(filename)) throw new Error('Unsafe art filename');
    const bytes = await fs.readFile(path.join(root, '.build/art-cache', filename));
    if (createHash('sha256').update(bytes).digest('hex') !== item.sha256)
      throw new Error(`Art checksum mismatch: ${item.id}`);
    const name = filename.replace(/\.[^.]+$/, '.jpg');
    await sharp(bytes, { limitInputPixels: 40000000 })
      .rotate()
      .resize(1920, 1080, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toFile(path.join(output, name));
    const { id, collection, title, artist, date, note, order, source, colors, tags, collections } =
      item;
    await sharp(bytes, { limitInputPixels: 40000000 })
      .rotate()
      .resize(400, 225, { fit: 'cover' })
      .jpeg({ quality: 75 })
      .toFile(path.join(directory, 'art/thumbs', name));
    runtime.push({
      id,
      collection,
      title,
      artist,
      date,
      note,
      order,
      source,
      colors,
      tags,
      collections,
      thumbnail: `art/thumbs/${name}`,
      image: `art/images/${name}`,
    });
  }
  for (const item of runtime) {
    const provider =
      item.collection === 'reframed'
        ? 'Reframed Gallery'
        : item.collection === 'influential100'
          ? '100 Influential Paintings'
          : 'Modern Mix';
    item.collections = [provider, ...(item.collections || [])];
    item.tags = item.tags || [];
    item.colors = item.colors || [];
  }
  await fs.writeFile(path.join(directory, 'art/catalog.json'), JSON.stringify(runtime));
  console.log(`Packaged ${runtime.length} catalog entries; local art is resized for the C9`);
}
