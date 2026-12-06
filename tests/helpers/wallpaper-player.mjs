import fs from 'node:fs/promises';
import vm from 'node:vm';
const source = await fs.readFile(
  new URL('../../extras/wallpaper/app/wallpaper.js', import.meta.url),
  'utf8',
);
const browser = await fs.readFile(
  new URL('../../extras/wallpaper/app/art-browser.js', import.meta.url),
  'utf8',
);
const model = await fs.readFile(
  new URL('../../extras/wallpaper/app/art-model.js', import.meta.url),
  'utf8',
);
const art = await fs.readFile(
  new URL('../../extras/wallpaper/app/art.js', import.meta.url),
  'utf8',
);
export function player(params, { catalog = [] } = {}) {
  const mediaEvents = {},
    events = {},
    timers = new Map(),
    launches = [],
    nodes = {},
    images = [];
  let timerId = 0,
    closed = 0;
  const video = {
    style: {},
    paused: true,
    currentTime: 0,
    readyState: 4,
    error: null,
    addEventListener(name, callback) {
      mediaEvents[name] = callback;
    },
    pause() {
      this.paused = true;
    },
    load() {},
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    removeAttribute(name) {
      delete this[name];
    },
  };
  const document = {
    hidden: false,
    getElementById(id) {
      if (id === 'video') return video;
      return (nodes[id] ??= { textContent: '', style: {}, className: '' });
    },
    addEventListener(name, callback) {
      events[name] = callback;
    },
  };
  const sandbox = {
    document,
    PalmSystem: { launchParams: JSON.stringify(params) },
    PalmServiceBridge: function () {
      this.call = (uri, body) => {
        launches.push({ uri, body: JSON.parse(body) });
        this.onservicecallback('{"returnValue":true}');
      };
    },
    close() {
      closed++;
    },
    setTimeout(callback, ms) {
      timers.set(++timerId, { callback, ms });
      return timerId;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    Image: function () {
      this.width = 1920;
      this.height = 1080;
      images.push(this);
    },
    XMLHttpRequest: function () {
      this.open = () => {};
      this.send = () => {
        this.responseText = JSON.stringify(catalog);
        this.onload();
      };
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(model, sandbox);
  vm.runInNewContext(browser, sandbox);
  vm.runInNewContext(art, sandbox);
  vm.runInNewContext(source, sandbox);
  return {
    video,
    document,
    events,
    mediaEvents,
    launches,
    nodes,
    timers,
    images,
    sandbox,
    closed: () => closed,
    flush() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(({ callback }) => callback());
    },
    fire(ms) {
      const entry = [...timers.entries()].find(([, value]) => value.ms === ms);
      if (!entry) throw new Error(`No timer ${ms}`);
      timers.delete(entry[0]);
      entry[1].callback();
    },
    completeImage({ width = 1920, height = 1080, error = false } = {}) {
      const image = images.shift();
      image.width = width;
      image.height = height;
      if (error) image.onerror();
      else image.onload();
      return image;
    },
  };
}
