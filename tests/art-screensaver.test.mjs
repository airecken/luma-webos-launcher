import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { player } from './helpers/wallpaper-player.mjs';
const catalog = [
  {
    id: 'one',
    collection: 'reframed',
    title: 'Title <script>',
    artist: 'Artist',
    date: '1905',
    image: 'art/images/one.jpg',
    note: 'A written explanation.',
  },
  {
    id: 'two',
    collection: 'reframed',
    title: 'Second',
    artist: 'Artist',
    image: 'art/images/two.jpg',
    note: 'Second explanation.',
  },
  {
    id: 'three',
    collection: 'influential100',
    title: 'Study',
    artist: 'Painter',
    image: 'art/images/three.jpg',
    order: 1,
  },
];
test('art filters collections, fits portraits, displays plain labels and advances offline', () => {
  const p = player(
    {
      mode: 'art',
      collection: 'reframed',
      interval: 30,
      labels: true,
      matte: true,
      shuffle: false,
    },
    { catalog },
  );
  p.completeImage({ width: 800, height: 1200 });
  assert.equal(p.video.paused, true);
  assert.equal(p.nodes['art-stage'].className, 'art-matte');
  assert.equal(p.nodes['art-title'].textContent, 'Title <script>');
  assert.equal(p.nodes['art-note'].textContent, 'A written explanation.');
  assert.equal(p.sandbox.artState().count, 2);
  assert.equal(p.sandbox.artState().loaded, true);
  p.fire(18000);
  assert.equal(p.nodes['art-caption'].style.display, 'none');
  p.fire(30000);
  p.completeImage();
  assert.equal(p.sandbox.artState().title, 'Second');
  assert.equal(p.nodes['art-stage'].className, '');
  p.events.keydown({ preventDefault() {} });
  assert.equal(p.closed(), 1);
  assert.equal(p.sandbox.artState().active, false);
  assert.equal(p.launches[0].body.id, 'com.denisefremov.luma');
  assert.equal(p.timers.size, 0);
});
test('stale image loads cannot replace a newer slide and hiding cancels work', () => {
  const p = player({ mode: 'art', collection: 'all', labels: false, shuffle: false }, { catalog });
  p.sandbox.artNext();
  p.completeImage();
  assert.equal(p.sandbox.artState().loaded, false);
  p.completeImage();
  assert.equal(p.sandbox.artState().loaded, true);
  assert.equal(p.nodes['art-caption'].style.display, 'none');
  p.document.hidden = true;
  p.events.visibilitychange();
  assert.equal(p.timers.size, 0);
  assert.equal(p.sandbox.artState().active, false);
});
test('an entirely broken collection returns Home after bounded attempts', () => {
  const p = player({ mode: 'art', collection: 'reframed', shuffle: false }, { catalog });
  for (let attempt = 0; attempt < 4; attempt++) {
    p.completeImage({ error: true });
    p.fire(200);
  }
  p.fire(2500);
  assert.equal(p.closed(), 1);
});
test('packaged art metadata retains the old study collection and a sourced Reframed set', async () => {
  const entries = JSON.parse(
    await fs.readFile(new URL('../extras/art/catalog.json', import.meta.url), 'utf8'),
  );
  assert.equal(entries.filter((x) => x.collection === 'influential100').length, 100);
  assert.equal(entries.filter((x) => x.collection === 'modern_mix').length, 16);
  const reframed = entries.filter((x) => x.collection === 'reframed');
  assert.ok(reframed.length >= 2800);
  assert.equal(new Set(entries.map((x) => x.id)).size, entries.length);
  for (const item of entries) {
    assert.ok(item.note);
    if (!item.remote || item.offlineImage) assert.match(item.sha256, /^[a-f0-9]{64}$/);
    assert.match(item.source, /^https:\/\//);
  }
});
test('native idle requests cannot replace Luma art with the old Gallery app', async () => {
  const source = await fs.readFile(new URL('../extras/c9/home-watch.js', import.meta.url), 'utf8');
  const context = { module: { exports: {} }, require: { main: null } };
  vm.runInNewContext(source, context);
  let closed = 0,
    launched = 0;
  const route = context.module.exports.createSaverRouter({
    enabled: () => false,
    installed: () => false,
    launch: () => launched++,
    closeNative: () => closed++,
    log: () => {},
  });
  route({
    foregroundAppInfo: [
      { appId: 'com.airecken.luma.wallpaper', windowType: '_WEBOS_WINDOW_TYPE_CARD' },
      { appId: 'com.webos.app.screensaver' },
    ],
  });
  assert.equal(launched, 0);
  assert.equal(closed, 1);
});
test('full-catalog filters combine artist, collection, tag and color without modifying source data', async () => {
  const source = await fs.readFile(
    new URL('../extras/wallpaper/app/art-model.js', import.meta.url),
    'utf8',
  );
  const context = { window: {} };
  vm.runInNewContext(source, context);
  const model = context.window.ArtModel;
  const works = [
    {
      id: 'a',
      title: 'Morning',
      artist: 'Monet',
      collections: ['Winter'],
      tags: ['Landscape'],
      colors: ['Blue'],
    },
    {
      id: 'b',
      title: 'Evening',
      artist: 'Monet',
      collections: ['Harbours'],
      tags: ['Landscape'],
      colors: ['Orange'],
    },
    {
      id: 'c',
      title: 'Portrait',
      artist: 'Other',
      collections: ['Winter'],
      tags: ['Portrait'],
      colors: ['Blue'],
    },
  ];
  assert.deepEqual(
    Array.from(
      model.filter(
        works,
        { artist: 'Monet', collection: 'Winter', tag: 'Landscape', color: 'Blue' },
        [],
      ),
      (x) => x.id,
    ),
    ['a'],
  );
  assert.equal(model.filter(works, { query: 'monet' }, []).length, 2);
  assert.equal(model.filter(works, { favorites: true }, ['b']).length, 1);
  assert.equal(model.facet(works, 'artists').find((x) => x.name === 'Monet').count, 2);
  assert.equal(works.length, 3);
});
test('failed remote artwork falls back to the packaged study collection', () => {
  const items = catalog.map((item) => ({
    ...item,
    image:
      item.collection === 'reframed'
        ? 'https://cdn.reframed.gallery/' + item.id + '.jpg'
        : item.image,
  }));
  const p = player({ mode: 'art', collection: 'reframed', shuffle: false }, { catalog: items });
  p.completeImage({ error: true });
  p.fire(200);
  p.completeImage({ error: true });
  p.fire(200);
  p.completeImage();
  assert.equal(p.sandbox.artState().title, 'Study');
  assert.equal(p.sandbox.artState().loaded, true);
});
test('an unattended art browser becomes an artwork display and hiding cancels its idle timer', () => {
  const p = player({ mode: 'art', collection: 'reframed', shuffle: false }, { catalog });
  p.sandbox.artBrowserVisible = true;
  p.sandbox.artBrowserResults = catalog.slice(0, 2);
  p.sandbox.artBrowserTouch();
  p.fire(120000);
  p.completeImage();
  p.completeImage();
  assert.equal(p.sandbox.artBrowserState().visible, false);
  assert.equal(p.sandbox.artState().loaded, true);
  p.document.hidden = true;
  p.events.visibilitychange();
  assert.equal(p.timers.size, 0);
});
test('remote arrows pass Search without opening the keyboard; OK edits and Back returns to browsing', () => {
  const p = player({ url: 'https://example.com/video.mp4' });
  const rect = (top) => ({ left: 100, top, width: 200, height: 50 });
  const search = {
    tagName: 'INPUT',
    readOnly: true,
    value: 'Monet',
    getBoundingClientRect: () => rect(200),
    focus() {
      p.document.activeElement = this;
    },
    blur() {
      p.document.activeElement = null;
    },
  };
  const tab = {
    tagName: 'BUTTON',
    getBoundingClientRect: () => rect(100),
    focus() {
      p.document.activeElement = this;
    },
  };
  p.sandbox.artBrowserSession = true;
  p.sandbox.artBrowserVisible = true;
  p.document.querySelectorAll = () => [search, tab];
  p.document.activeElement = search;
  p.sandbox.artBrowserKey({ keyCode: 38 });
  assert.equal(p.document.activeElement, tab);
  assert.equal(search.readOnly, true);
  p.document.activeElement = search;
  p.sandbox.artBrowserKey({ keyCode: 13 });
  assert.equal(search.readOnly, false);
  let renders = 0;
  p.sandbox.artBrowserRender = () => renders++;
  p.sandbox.artBrowserKey({ keyCode: 461 });
  assert.equal(search.readOnly, true);
  assert.equal(renders, 1);
  assert.equal(p.closed(), 0);
  assert.equal(p.sandbox.artBrowserFilters.query, 'Monet');
});

test('art requested while hidden begins when webOS presents the app', () => {
  const p = player({ mode: 'art', collection: 'reframed', shuffle: false }, { catalog });
  p.document.hidden = true;
  p.completeImage();
  assert.equal(p.sandbox.artState().loaded, false);
  p.document.hidden = false;
  p.events.visibilitychange();
  p.completeImage();
  assert.equal(p.sandbox.artState().loaded, true);
  assert.equal(p.sandbox.artState().title, 'Title <script>');
});
