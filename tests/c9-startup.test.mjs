import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../extras/c9/home-watch.js', import.meta.url), 'utf8');
const context = { module: { exports: {} }, require: { main: null } };
vm.runInNewContext(source, context);
const { createStartupRouter, createRouter, createSaverRouter } = context.module.exports;
function fixture({ started = false, active = null, outcomes = [true] } = {}) {
  const timers = new Map();
  const launches = [];
  let counter = 0;
  const router = createStartupRouter({
    started: () => started,
    wasActive: () => active,
    markStarted: () => {
      started = true;
    },
    rememberActive: (value) => {
      active = value;
    },
    installed: () => true,
    launch: (id, done) => {
      launches.push(id);
      done(outcomes.shift() ?? true);
    },
    later: (fn, ms) => {
      const id = ++counter;
      timers.set(id, { fn, ms });
      return id;
    },
    cancel: (id) => timers.delete(id),
    log: () => {},
  });
  return {
    router,
    launches,
    timers,
    started: () => started,
    rememberedActive: () => active,
    fire: () => {
      const [id, { fn }] = timers.entries().next().value;
      timers.delete(id);
      fn();
    },
  };
}
const ready = { foregroundAppInfo: [{ appId: 'com.webos.app.hdmi2' }] };
const power = (state) => ({ returnValue: true, state });
test('boot launch waits for both app readiness and active display, then runs once', () => {
  const f = fixture();
  f.router.power(power('Active'));
  assert.equal(f.timers.size, 0);
  f.router.foreground(ready);
  assert.equal([...f.timers.values()][0].ms, 5000);
  f.fire();
  assert.deepEqual(f.launches, ['com.denisefremov.luma']);
  assert.equal(f.started(), true);
  f.router.power(power('Active'));
  f.router.foreground(ready);
  assert.equal(f.timers.size, 0);
});
test('watcher restart and duplicate subscription replies do not steal focus', () => {
  const f = fixture({ started: true, active: true });
  f.router.foreground(ready);
  f.router.power(power('Active'));
  assert.equal(f.timers.size, 0);
  assert.equal(f.launches.length, 0);
});
test('a real standby-to-active transition opens Luma once', () => {
  const f = fixture({ started: true, active: true });
  f.router.foreground(ready);
  f.router.power(power('Suspend'));
  f.router.power(power('Active'));
  f.router.power(power('Active'));
  assert.equal(f.timers.size, 1);
  f.fire();
  assert.equal(f.launches.length, 1);
});
test('native screensaver activation and dismissal do not open Home over paused media', () => {
  const f = fixture({ started: true, active: true });
  f.router.foreground({ foregroundAppInfo: [{ appId: 'com.beb.plxnative' }] });
  f.router.power(power('Screen Saver'));
  assert.equal(f.rememberedActive(), true);
  f.router.foreground({
    foregroundAppInfo: [{ appId: 'com.ammar027.lumen.gallery.c9test' }],
  });
  f.router.power(power('Active'));
  f.router.power(power('Screen Off'));
  f.router.power(power('Active'));
  assert.equal(f.timers.size, 0);
  assert.equal(f.launches.length, 0);
  // A watcher restart during Gallery must retain the last real awake state.
  const restarted = fixture({ started: true, active: f.rememberedActive() });
  restarted.router.foreground(ready);
  restarted.router.power(power('Active'));
  assert.equal(restarted.timers.size, 0);
});
test('turning off or stopping cancels a pending launch', () => {
  const f = fixture();
  f.router.foreground(ready);
  f.router.power(power('Active'));
  f.router.power(power('Suspend'));
  assert.equal(f.timers.size, 0);
  f.router.power(power('Active'));
  f.router.stop();
  assert.equal(f.timers.size, 0);
  assert.equal(f.launches.length, 0);
});
test('temporary launch failures retry, but stop after three attempts', () => {
  const f = fixture({ outcomes: [false, false, false] });
  f.router.foreground(ready);
  f.router.power(power('Active'));
  f.fire();
  f.fire();
  f.fire();
  assert.equal(f.launches.length, 3);
  assert.equal(f.timers.size, 0);
  assert.equal(f.started(), false);
});
test('Home redirection and Gallery routing remain available', () => {
  const launched = [];
  const router = createRouter({
    consumeBypass: () => false,
    installed: () => true,
    launch: (id, cb) => {
      launched.push(id);
      cb(true);
    },
    close: () => {},
    log: () => {},
  });
  router({ foregroundAppInfo: [{ appId: 'com.webos.app.home' }] });
  assert.equal(launched[0], 'com.denisefremov.luma');
  const saver = createSaverRouter({
    enabled: () => true,
    installed: () => true,
    launch: (payload, cb) => {
      launched.push(payload.id);
      cb(true);
    },
    closeNative: () => {},
    log: () => {},
  });
  saver({ foregroundAppInfo: [{ appId: 'com.webos.app.screensaver' }] });
  assert.equal(launched[1], 'com.ammar027.lumen.gallery.c9test');
});
