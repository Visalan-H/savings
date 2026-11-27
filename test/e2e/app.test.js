import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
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

beforeEach(async () => {
  await page.run(() => localStorage.clear());
  await page.reload();
  page.errors.length = 0;
});

async function addJar(name, price) {
  await page.tap('[data-act="new"]');
  await page.type('#n-name', name);
  await page.type('#n-target', price);
  await page.tapText('#sheet button', 'Add jar');
}

async function dropCoin(amount, note = '') {
  await page.tap(`[data-amount="${amount}"]`);
  if (note) await page.type('#note', note);
  await page.tap('#drop');
}

const toast = () => page.text('#toast:not([hidden]) span');
const log = () => page.texts('.log li');
const shelf = () => page.texts('.shelf .jar:not(.add) .jar-name');
const pickedJar = () => page.text('.jar[aria-pressed="true"] .jar-name');

test('a first open asks for a first jar', async () => {
  assert.equal(await page.text('.first h2'), 'Start with one jar');
  await page.tapText('button', 'Add your first jar');
  assert.equal(await page.run(() => document.getElementById('sheet').open), true);
});

test('new jar form refuses empty fields and points at the missing one', async () => {
  await page.tap('[data-act="new"]');
  await page.type('#n-name', 'Bike');
  await page.tapText('#sheet button', 'Add jar');
  assert.equal(await page.run(() => !document.getElementById('n-err').hidden), true);
  assert.equal(await page.run(() => document.activeElement.id), 'n-target');
});

test('I drop a saving, reload, and it is still there', async () => {
  await addJar('Bike', '40000');
  await dropCoin(200, 'Cooked at home');
  assert.equal(await toast(), 'Dropped ₹200 into Bike');
  await page.reload();
  assert.deepEqual(await log(), ['Cooked at home Bike, Today +₹200']);
  assert.equal(await page.text('.status'), '₹39,800 more fills Bike');
});

test('undo takes a drop back out, also after a reload', async () => {
  await addJar('Bike', '40000');
  await dropCoin(100);
  await page.tap('#undo');
  assert.equal(await page.text('.empty'), 'Your savings show here. Pick a coin and drop it in.');
  await page.reload();
  assert.equal(await page.text('.empty'), 'Your savings show here. Pick a coin and drop it in.');
});

test('the jar I saved into last is picked after a reload', async () => {
  await addJar('Bike', '40000');
  await addJar('Goa trip', '15000');
  await page.tapText('.jar-name', 'Bike');
  await dropCoin(50);
  await page.reload();
  assert.equal(await pickedJar(), 'Bike');
});

test('the drop button names the amount and jar, and waits for an amount', async () => {
  await addJar('Bike', '40000');
  assert.equal(await page.run(() => document.getElementById('drop').disabled), true);
  await page.tap('[data-act="other"]');
  await page.type('#amount', '1,2a50');
  assert.equal(await page.run(() => document.getElementById('amount').value), '1250');
  assert.equal(await page.text('#drop'), 'Drop ₹1,250 into Bike');
  await page.tap('#drop');
  assert.equal(await toast(), 'Dropped ₹1,250 into Bike');
});

test('a full jar can be marked bought, and undo puts it back', async () => {
  await addJar('Goa trip', '500');
  await addJar('Bike', '40000');
  await page.tapText('.jar-name', 'Goa trip');
  await dropCoin(500);
  assert.equal(await toast(), 'Goa trip is full. Time to buy it.');
  await page.tapText('button', 'Mark as bought');
  assert.deepEqual(await shelf(), ['Bike']);
  assert.equal(await pickedJar(), 'Bike');
  await page.tap('#undo');
  assert.deepEqual(await shelf(), ['Goa trip', 'Bike']);
});

test('I can fix an entry, move it to another jar, and delete it with undo', async () => {
  await addJar('Bike', '40000');
  await addJar('Phone', '25000');
  await page.tapText('.jar-name', 'Bike');
  await dropCoin(200, 'Tea at home');
  await page.tap('.log button');
  await page.type('#e-amt', '300');
  await page.tapText('#sheet .opt', 'Phone');
  await page.tapText('#sheet button', 'Save changes');
  assert.deepEqual(await log(), ['Tea at home Phone, Today +₹300']);
  await page.tap('.log button');
  await page.tap('#e-del');
  assert.equal(await toast(), 'Deleted ₹300 from Phone');
  await page.tap('#undo');
  assert.deepEqual(await log(), ['Tea at home Phone, Today +₹300']);
});

test('an edit with no amount is refused', async () => {
  await addJar('Bike', '40000');
  await dropCoin(100);
  await page.tap('.log button');
  await page.type('#e-amt', '');
  await page.tapText('#sheet button', 'Save changes');
  assert.equal(await page.run(() => !document.getElementById('e-err').hidden), true);
  assert.deepEqual(await log(), ['No reason given Bike, Today +₹100']);
});

test('coins learn my usual amounts', async () => {
  await addJar('Bike', '40000');
  for (const n of ['350', '350', '75']) {
    await page.tap('[data-act="other"]');
    await page.type('#amount', n);
    await page.tap('#drop');
  }
  assert.deepEqual(await page.texts('.coin[data-amount]'), ['₹50', '₹75', '₹100', '₹350']);
});

test('damaged saved data starts fresh and keeps a copy', async () => {
  await page.run(() => localStorage.setItem('savings.v1', '{bad'));
  await page.reload();
  assert.equal(await page.text('.first h2'), 'Start with one jar');
  assert.match(await toast(), /looked damaged/);
  assert.equal(await page.run(() => localStorage.getItem('savings.v1.corrupt')), '{bad');
});

test('when the phone cannot save, the screen does not pretend it did', async () => {
  await addJar('Bike', '40000');
  await page.run(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await dropCoin(100);
  assert.equal(await toast(), 'Could not save on this phone. Free some space and try again.');
  assert.equal(await page.text('.empty'), 'Your savings show here. Pick a coin and drop it in.');
});

test('names are shown as text, never run as code', async () => {
  await addJar('<img src=x onerror="window.hacked=1">', '100');
  assert.equal(await page.run(() => window.hacked ?? null), null);
  assert.deepEqual(await shelf(), ['<img src=x onerror="window.hacked=1">']);
});

test('nothing spills sideways on small phones, even with long names', async () => {
  await addJar('A very long jar name for a new motorbike', '9999999');
  await dropCoin(500, 'An unusually long reason that goes on and on about skipping lunch');
  for (const [w, h] of [[320, 640], [390, 844]]) {
    await page.resize(w, h);
    const spill = await page.run(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(spill, 0, `spills ${spill}px at ${w}px`);
  }
  await page.resize(390, 844);
});

test('no script errors during a full session', async () => {
  await addJar('Bike', '40000');
  await dropCoin(100, 'x');
  await page.tap('.log button');
  await page.tapText('#sheet button', 'Cancel');
  assert.deepEqual(page.errors, []);
});
