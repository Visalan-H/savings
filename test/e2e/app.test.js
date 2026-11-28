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
  assert.equal(await page.text('.status span'), '₹39,800 more fills Bike');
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
  assert.equal(await toast(), 'Goa trip: goal reached');
  assert.equal(await page.text('.status strong'), 'Goa trip');
  assert.equal(await page.text('.status .bought'), 'Bought');
  await page.tap('.status .bought');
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

const DAY = 864e5;

const captureDownload = () => page.run(() => {
  window.__dl = null;
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = blob => { window.__blob = blob; return make(blob); };
  HTMLAnchorElement.prototype.click = function () { window.__dl = { name: this.download }; };
});

const downloaded = () => page.run(async () => ({ name: window.__dl?.name, text: window.__blob ? await window.__blob.text() : null }));

const pickFile = (name, text) => page.run((n, t) => {
  const input = document.querySelector('#restore-file');
  const dt = new DataTransfer();
  dt.items.add(new File([t], n, { type: 'application/json' }));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}, name, text);

const sheetText = () => page.run(() => document.getElementById('sheet').innerText.replace(/\s+/g, ' ').trim());
const stored = () => page.run(() => localStorage.getItem('savings.v1'));

async function backupFile() {
  await captureDownload();
  await page.tap('[data-act="backup-sheet"]');
  await page.tapText('#sheet button', 'Backup');
  return downloaded();
}

test('backup saves a dated file with everything and records the date', async () => {
  await addJar('Bike', '40000');
  await dropCoin(200, 'Tea');
  const file = await backupFile();
  const today = await page.run(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  assert.equal(file.name, `savings-backup-${today}.json`);
  const data = JSON.parse(file.text);
  assert.equal(data.buckets.length, 1);
  assert.equal(data.entries.length, 1);
  assert.equal(typeof JSON.parse(await stored()).settings.lastBackupAt, 'number');
  assert.equal(await toast(), 'Backup file downloaded');
});

test('a backup whose saving points to a missing jar is refused and changes nothing', async () => {
  await addJar('Bike', '40000');
  await dropCoin(200, 'Tea');
  const bad = JSON.parse(await stored());
  bad.entries[0].bucketId = 'gone';
  const before = await stored();
  await page.tap('[data-act="backup-sheet"]');
  await pickFile('bad.json', JSON.stringify(bad));
  assert.match(await sheetText(), /not a savings backup/i);
  assert.equal(await stored(), before);
});

test('a save made in another copy shows up here', async () => {
  await addJar('Bike', '40000');
  await page.run(() => {
    const l = JSON.parse(localStorage.getItem('savings.v1'));
    l.buckets.push({ id: 'other', name: 'Phone', target: 25000, status: 'active', createdAt: 1, boughtAt: null });
    localStorage.setItem('savings.v1', JSON.stringify(l));
    window.dispatchEvent(new StorageEvent('storage', { key: 'savings.v1' }));
  });
  assert.deepEqual(await shelf(), ['Bike', 'Phone']);
});

test('restore after cleared storage brings the jar and saving back', async () => {
  await addJar('Bike', '40000');
  await dropCoin(200, 'Tea');
  const file = await backupFile();
  await page.run(() => localStorage.clear());
  await page.reload();
  await page.tap('[data-act="backup-sheet"]');
  await pickFile('b.json', file.text);
  assert.match(await sheetText(), /This file has 1 jar and 1 saving\. Replace everything on this phone\?/);
  await page.tapText('#sheet button', 'Replace');
  assert.deepEqual(await shelf(), ['Bike']);
  assert.deepEqual(await log(), ['Tea Bike, Today +₹200']);
});

test('cancel on restore leaves my data alone', async () => {
  await addJar('Bike', '40000');
  const file = await backupFile();
  await addJar('Phone', '25000');
  const before = await stored();
  await page.tap('[data-act="backup-sheet"]');
  await pickFile('b.json', file.text);
  await page.tapText('#sheet button', 'Cancel');
  assert.equal(await stored(), before);
  assert.deepEqual(await shelf(), ['Bike', 'Phone']);
});

test('a file that is not a backup shows an error and changes nothing', async () => {
  await addJar('Bike', '40000');
  const before = await stored();
  await page.tap('[data-act="backup-sheet"]');
  await pickFile('x.json', 'hello');
  assert.match(await sheetText(), /not a savings backup/i);
  assert.equal(await stored(), before);
});

test('the reminder shows after 30 days, opens backup, and goes away after backing up', async () => {
  await addJar('Bike', '40000');
  assert.equal(await page.text('.nudge'), null);
  await page.run(d => {
    const l = JSON.parse(localStorage.getItem('savings.v1'));
    l.buckets[0].createdAt = Date.now() - 31 * d;
    localStorage.setItem('savings.v1', JSON.stringify(l));
  }, DAY);
  await page.reload();
  assert.match(await page.text('.nudge'), /over 30 days/);
  await captureDownload();
  await page.tap('.nudge');
  await page.tapText('#sheet button', 'Backup');
  assert.equal(await page.text('.nudge'), null);
});

async function buyGoaTrip() {
  await addJar('Goa trip', '300');
  await dropCoin(200, 'Tea at home');
  await dropCoin(100, 'Skipped lunch');
  await page.tap('.status .bought');
}

test('a bought jar sits in the archive with its target, total and date', async () => {
  await buyGoaTrip();
  const [row] = await page.texts('.archive li');
  assert.match(row, /^Goa trip Saved ₹300 of ₹300, bought \d{1,2} \w{3} \d{4}$/);
});

test('I can open a bought jar, edit one of its savings and see it change', async () => {
  await buyGoaTrip();
  await page.tap('[data-act="archive"]');
  assert.match(await page.text('#sheet h2'), /Goa trip/);
  assert.equal((await page.texts('#sheet .log li')).length, 2);
  await page.tapText('#sheet .log button', 'Tea at home');
  await page.type('#e-amt', '250');
  await page.tapText('#sheet button', 'Save changes');
  assert.match((await page.texts('.archive li'))[0], /Saved ₹350 of ₹300/);
});

test('with every jar bought I see the archive, savings and an add-jar button', async () => {
  await buyGoaTrip();
  assert.equal(await page.text('.first'), null);
  assert.equal((await page.texts('[aria-label="Recent savings"] li')).length, 2);
  await page.tap('[data-act="new"]');
  assert.equal(await page.run(() => document.getElementById('sheet').open), true);
  await page.reload();
  assert.equal(await page.text('.first'), null);
  assert.equal((await page.texts('.archive li')).length, 1);
});

test('Show all lists every saving newest first and opens each to edit', async () => {
  await addJar('Bike', '40000');
  for (let i = 1; i <= 10; i++) await dropCoin(i % 2 ? 50 : 100, `Drop ${i}`);
  assert.equal((await page.texts('.log li')).length, 8);
  await page.tapText('button', 'Show all');
  const rows = await page.texts('#sheet .log li');
  assert.equal(rows.length, 10);
  assert.match(rows[0], /^Drop 10 /);
  assert.match(rows[9], /^Drop 1 /);
  await page.tapText('#sheet .log button', 'Drop 1Bike');
  assert.equal(await page.run(() => document.getElementById('e-amt').value), '50');
});

const manyJars = async () => { for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) await addJar(n, '1000'); };
const lum = hex => hex.match(/\w\w/g).map(h => parseInt(h, 16) / 255)
  .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const wait = ms => new Promise(r => setTimeout(r, ms));

test('picking a jar keeps the shelf scroll and focus on that jar', async () => {
  await manyJars();
  const r = await page.run(() => {
    document.querySelector('.shelf').scrollLeft = 200;
    const jar = document.querySelectorAll('.jar:not(.add)')[4];
    jar.focus();
    jar.click();
    return { left: document.querySelector('.shelf').scrollLeft, id: document.activeElement.dataset.id, want: jar.dataset.id };
  });
  assert.equal(r.left, 200);
  assert.equal(r.id, r.want);
});

test('picking a coin keeps focus on that coin', async () => {
  await addJar('Bike', '40000');
  const r = await page.run(() => {
    const coin = document.querySelectorAll('.coin[data-amount]')[1];
    coin.focus();
    coin.click();
    return [document.activeElement.dataset.act, document.activeElement.dataset.amount, coin.dataset.amount];
  });
  assert.deepEqual(r, ['coin', r[2], r[2]]);
});

test('undo stays while it has focus and hides 5 seconds after leaving', async () => {
  await addJar('Bike', '40000');
  await dropCoin(100);
  await page.run(() => document.getElementById('undo').dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
  await wait(5400);
  assert.equal(await toast(), 'Dropped ₹100 into Bike');
  await page.run(() => document.getElementById('undo').dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
  await wait(4000);
  assert.equal(await toast(), 'Dropped ₹100 into Bike');
  await wait(1400);
  assert.equal(await toast(), null);
});

test('undo stays while the pointer is on it', async () => {
  await addJar('Bike', '40000');
  await dropCoin(100);
  await page.run(() => document.getElementById('toast').dispatchEvent(new Event('pointerenter')));
  await wait(5400);
  assert.equal(await toast(), 'Dropped ₹100 into Bike');
});

test('jar amount text has 4.5:1 contrast on every jar colour', async () => {
  await manyJars();
  const pairs = await page.run(() => [...document.querySelectorAll('.jar:not(.add)')].slice(0, 4)
    .map(j => [j.style.getPropertyValue('--jc'), j.style.getPropertyValue('--jt')]));
  assert.equal(pairs.length, 4);
  for (const [fill, text] of pairs) assert.ok(ratio(fill, text) >= 4.5, `${text} on ${fill} is ${ratio(fill, text).toFixed(2)}`);
});

test('I can rename a jar and change its price, and its savings stay', async () => {
  await addJar('Bike', '40000');
  await dropCoin(200);
  await page.tap('.status .edit');
  assert.equal(await page.run(() => document.querySelector('#j-name').value), 'Bike');
  await page.type('#j-name', 'Road bike');
  await page.type('#j-target', '');
  await page.tapText('#sheet button', 'Save changes');
  assert.equal(await page.run(() => document.querySelector('#j-err').hidden), false);
  await page.type('#j-target', '200');
  await page.tapText('#sheet button', 'Save changes');
  assert.equal(await toast(), 'Changes saved');
  assert.deepEqual(await shelf(), ['Road bike']);
  assert.equal(await page.text('.status .bought'), 'Bought');
  await page.reload();
  assert.equal(await page.text('.jar-of'), 'of ₹200');
});

test('tapping the picked jar opens its edit sheet', async () => {
  await addJar('Bike', '40000');
  await addJar('Phone', '25000');
  await page.tapText('.jar-name', 'Bike');
  assert.equal(await page.run(() => document.getElementById('sheet').open), false);
  await page.tapText('.jar-name', 'Bike');
  assert.equal(await page.run(() => document.querySelector('#j-name')?.value), 'Bike');
});

test('deleting a jar removes it and its savings for good, and undo brings both back', async () => {
  await addJar('Bike', '40000');
  await addJar('Phone', '25000');
  await page.tapText('.jar-name', 'Bike');
  await dropCoin(200, 'Tea at home');
  await page.tap('.status .edit');
  await page.tap('#j-del');
  assert.equal(await toast(), 'Deleted Bike and its 1 saving');
  assert.deepEqual(await shelf(), ['Phone']);
  assert.equal(await page.text('.archive'), null);
  assert.deepEqual(await log(), []);
  await page.tap('#undo');
  assert.deepEqual(await shelf(), ['Bike', 'Phone']);
  assert.deepEqual(await log(), ['Tea at home Bike, Today +₹200']);
});

test('a jar can be marked bought before it is full', async () => {
  await addJar('Bike', '40000');
  await addJar('Phone', '25000');
  await page.tapText('.jar-name', 'Bike');
  await dropCoin(200);
  await page.tap('.status .edit');
  await page.tap('#j-bought');
  assert.equal(await toast(), 'Bike bought');
  assert.deepEqual(await shelf(), ['Phone']);
  assert.match(await page.text('.archive li'), /^Bike Saved ₹200 of ₹40,000, bought/);
});
