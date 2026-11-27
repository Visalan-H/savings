import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, serve } from './browser.js';

let server, browser, page;

before(async () => {
  server = await serve();
  browser = await launch();
  page = browser.page;
  await page.resize(390, 844);
  await page.goto(server.url);
});

after(async () => {
  await browser?.close();
  server?.close();
});

const fetchInfo = path => page.run(async p => {
  const r = await fetch(p);
  return { status: r.status, type: r.headers.get('content-type') };
}, path);

test('page links a manifest that describes the installed app', async () => {
  const href = await page.run(() => document.querySelector('link[rel="manifest"]')?.getAttribute('href'));
  assert.ok(href, 'no manifest link');
  const manifest = await page.run(async h => (await fetch(h)).json(), href);
  assert.equal(manifest.name, 'Savings jars');
  assert.equal(manifest.short_name, 'Savings');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#edf2f4');
  assert.equal(manifest.theme_color, '#edf2f4');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  const sizes = manifest.icons.map(i => `${i.sizes}${i.purpose === 'maskable' ? ' maskable' : ''}`).sort();
  assert.deepEqual(sizes, ['192x192', '512x512', '512x512 maskable']);
});

test('manifest and every icon load with the right content type', async () => {
  const manifest = await fetchInfo('manifest.webmanifest');
  assert.equal(manifest.status, 200);
  assert.match(manifest.type, /manifest\+json|application\/json/);
  const icons = await page.run(async () => (await (await fetch('manifest.webmanifest')).json()).icons.map(i => i.src));
  assert.equal(icons.length, 3);
  for (const src of icons) {
    const info = await fetchInfo(src);
    assert.equal(info.status, 200, src);
    assert.equal(info.type, 'image/png', src);
  }
});

test('service worker registers, takes control and caches the app shell', async () => {
  const state = await page.run(async () => {
    const reg = await navigator.serviceWorker.ready;
    const names = await caches.keys();
    const urls = [];
    for (const n of names) for (const req of await (await caches.open(n)).keys()) urls.push(new URL(req.url).pathname);
    return { active: !!reg.active, names, urls };
  });
  assert.ok(state.active);
  assert.equal(state.names.length, 1);
  for (const p of ['/', '/app.css', '/src/app.js', '/src/core.js', '/src/store.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-512-maskable.png']) {
    assert.ok(state.urls.includes(p), `${p} not precached`);
  }
});

test('a changed file on the server reaches the page on the next load', async () => {
  const file = new URL('../../app.css', import.meta.url);
  const original = readFileSync(file);
  const marker = `/* fresh-${Date.now()} */`;
  const cached = () => page.run(async () => (await caches.match('/app.css')).text());
  const waitFor = async test => { for (let i = 0; i < 50 && !test(await cached()); i++) await new Promise(r => setTimeout(r, 100)); };
  try {
    writeFileSync(file, `${original}\n${marker}`);
    await page.reload();
    await waitFor(css => css.includes(marker));
    assert.ok((await cached()).includes(marker), 'background refresh never updated the cache');
    await page.reload();
    assert.ok((await page.run(async () => (await fetch('/app.css')).text())).includes(marker));
  } finally {
    writeFileSync(file, original);
  }
  await page.reload();
  await waitFor(css => !css.includes(marker));
});

test('app still loads from the cache when the server is gone', async () => {
  server.close();
  server.closeAllConnections?.();
  await page.reload();
  assert.equal(await page.run(() => document.title), 'Savings jars');
  assert.ok(await page.text('#app'));
});
