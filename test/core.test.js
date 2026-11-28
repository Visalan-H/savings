import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLedger, addBucket, addEntry, savedIn, pickedBucket, isReached, markBought, activeBuckets, quickAmounts, parseAmount, updateEntry, removeEntry, recentReasons, backupDue, markBackedUp, boughtBuckets, entriesNewestFirst, updateBucket, deleteBucket } from '../src/core.js';

test('saving into a jar adds to its total', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: 'Cooked at home' }, { id: 'e1', now: 2 });
  l = addEntry(l, { bucketId: 'b1', amount: 150, note: '' }, { id: 'e2', now: 3 });
  assert.equal(savedIn(l, 'b1'), 500);
});

test('the picked jar is the one I saved into last', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Phone', target: 25000 }, { id: 'b2', now: 2 });
  assert.equal(pickedBucket(l).id, 'b1');
  l = addEntry(l, { bucketId: 'b2', amount: 100, note: '' }, { id: 'e1', now: 3 });
  assert.equal(pickedBucket(l).id, 'b2');
});

test('a full jar can be marked bought and leaves the shelf', () => {
  let l = addBucket(emptyLedger(), { name: 'Goa trip', target: 500 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Bike', target: 40000 }, { id: 'b2', now: 2 });
  l = addEntry(l, { bucketId: 'b1', amount: 300, note: '' }, { id: 'e1', now: 3 });
  assert.equal(isReached(l, 'b1'), false);
  l = addEntry(l, { bucketId: 'b1', amount: 200, note: '' }, { id: 'e2', now: 4 });
  assert.equal(isReached(l, 'b1'), true);
  l = markBought(l, 'b1', 5);
  assert.deepEqual(activeBuckets(l).map(b => b.id), ['b2']);
  assert.equal(pickedBucket(l).id, 'b2');
  assert.equal(savedIn(l, 'b1'), 500);
});

test('coins start at 50, 100, 200 and 500 with no history', () => {
  assert.deepEqual(quickAmounts(emptyLedger()), [50, 100, 200, 500]);
});

test('coins show my 4 most-used amounts, ignoring big one-off deposits', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 0 });
  const amounts = [350, 350, 350, 150, 150, 500, 500, 200, 25000, 25000, 25000, 25000, 75];
  amounts.forEach((amount, i) => { l = addEntry(l, { bucketId: 'b1', amount, note: '' }, { id: 'e' + i, now: i + 1 }); });
  assert.deepEqual(quickAmounts(l), [75, 150, 350, 500]);
});

test('a new amount fills a free coin slot before the defaults', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 0 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: '' }, { id: 'e1', now: 1 });
  assert.deepEqual(quickAmounts(l), [50, 100, 200, 350]);
});

test('typed amounts become whole rupees, and junk is refused', () => {
  assert.equal(parseAmount('350'), 350);
  assert.equal(parseAmount(' 1,200 '), 1200);
  assert.equal(parseAmount('₹75'), 75);
  for (const bad of ['', '   ', '0', '000', 'abc', '12.50', '-40', '10000000']) assert.equal(parseAmount(bad), null, bad);
});

test('an entry can be fixed or deleted', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Phone', target: 25000 }, { id: 'b2', now: 2 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: 'Cooked at home' }, { id: 'e1', now: 3 });
  l = updateEntry(l, 'e1', { amount: 300, bucketId: 'b2', note: 'Tea at home' });
  assert.equal(savedIn(l, 'b1'), 0);
  assert.equal(savedIn(l, 'b2'), 300);
  assert.equal(l.entries[0].note, 'Tea at home');
  assert.equal(l.entries[0].date, 3);
  l = removeEntry(l, 'e1');
  assert.equal(savedIn(l, 'b2'), 0);
});

test('past reasons are offered most-used first, blanks skipped', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 0 });
  ['Walked', 'Cooked at home', '', 'Cooked at home', 'Tea at home'].forEach((note, i) => {
    l = addEntry(l, { bucketId: 'b1', amount: 100, note }, { id: 'e' + i, now: i + 1 });
  });
  assert.deepEqual(recentReasons(l, 2), ['Cooked at home', 'Tea at home']);
});

test('bad input is refused loudly', () => {
  const l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  assert.throws(() => addEntry(l, { bucketId: 'b1', amount: 0, note: '' }, { id: 'e1', now: 2 }), RangeError);
  assert.throws(() => addEntry(l, { bucketId: 'nope', amount: 10, note: '' }, { id: 'e1', now: 2 }), RangeError);
  assert.throws(() => addBucket(l, { name: '  ', target: 100 }, { id: 'b2', now: 2 }), RangeError);
  assert.throws(() => addBucket(l, { name: 'Laptop', target: 0 }, { id: 'b2', now: 2 }), RangeError);
});

test('with no jars, nothing is picked', () => {
  assert.equal(pickedBucket(emptyLedger()), null);
});

test('the largest allowed amount is 99,99,999', () => {
  assert.equal(parseAmount('9999999'), 9999999);
  assert.equal(parseAmount('99,99,999'), 9999999);
});

test('a bought jar takes no new savings', () => {
  let l = addBucket(emptyLedger(), { name: 'Goa trip', target: 100 }, { id: 'b1', now: 1 });
  l = markBought(l, 'b1', 2);
  assert.throws(() => addEntry(l, { bucketId: 'b1', amount: 50, note: '' }, { id: 'e1', now: 3 }), RangeError);
});

test('changes never alter the old ledger, so undo can restore it', () => {
  const before = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  const snapshot = JSON.stringify(before);
  const after = addEntry(before, { bucketId: 'b1', amount: 350, note: 'x' }, { id: 'e1', now: 2 });
  removeEntry(after, 'e1');
  markBought(after, 'b1', 3);
  assert.equal(JSON.stringify(before), snapshot);
});

const DAY = 864e5;
const withJar = now => addBucket(emptyLedger(), { name: 'Bike', target: 100 }, { id: 'b1', now });

test('no reminder with no jars', () => {
  assert.equal(backupDue(emptyLedger(), 100 * DAY), false);
});

test('with no backup yet, the 30 days count from the first jar', () => {
  const l = withJar(0);
  assert.equal(backupDue(l, 29 * DAY), false);
  assert.equal(backupDue(l, 31 * DAY), true);
});

test('with a backup, the 30 days count from the last backup', () => {
  const l = markBackedUp(withJar(0), 50 * DAY);
  assert.equal(backupDue(l, 79 * DAY), false);
  assert.equal(backupDue(l, 81 * DAY), true);
});

test('backing up records the date and clears the reminder', () => {
  const l = markBackedUp(withJar(0), 40 * DAY);
  assert.equal(l.settings.lastBackupAt, 40 * DAY);
  assert.equal(backupDue(l, 40 * DAY), false);
});

test('the archive lists bought jars, newest bought first', () => {
  let l = addBucket(emptyLedger(), { name: 'Goa trip', target: 500 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Phone', target: 900 }, { id: 'b2', now: 2 });
  l = addBucket(l, { name: 'Bike', target: 40000 }, { id: 'b3', now: 3 });
  l = markBought(l, 'b1', 10);
  l = markBought(l, 'b2', 20);
  assert.deepEqual(boughtBuckets(l).map(b => b.id), ['b2', 'b1']);
});

test('savings list newest first, for all jars or for one', () => {
  let l = addBucket(emptyLedger(), { name: 'Goa trip', target: 500 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Bike', target: 40000 }, { id: 'b2', now: 2 });
  l = addEntry(l, { bucketId: 'b1', amount: 100, note: '' }, { id: 'e1', now: 3 });
  l = addEntry(l, { bucketId: 'b2', amount: 100, note: '' }, { id: 'e2', now: 5 });
  l = addEntry(l, { bucketId: 'b1', amount: 100, note: '' }, { id: 'e3', now: 4 });
  assert.deepEqual(entriesNewestFirst(l).map(e => e.id), ['e2', 'e3', 'e1']);
  assert.deepEqual(entriesNewestFirst(l, 'b1').map(e => e.id), ['e3', 'e1']);
});

test('a jar can be renamed and repriced, keeping its savings', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: '' }, { id: 'e1', now: 2 });
  l = updateBucket(l, 'b1', { name: '  Road bike ', target: 300 });
  assert.equal(l.buckets[0].name, 'Road bike');
  assert.equal(l.buckets[0].target, 300);
  assert.equal(savedIn(l, 'b1'), 350);
  assert.equal(isReached(l, 'b1'), true);
  assert.throws(() => updateBucket(l, 'b1', { name: ' ', target: 300 }), RangeError);
  assert.throws(() => updateBucket(l, 'b1', { name: 'Bike', target: 0 }), RangeError);
});

test('deleting a jar removes it and its savings, and leaves the rest', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Phone', target: 25000 }, { id: 'b2', now: 2 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: '' }, { id: 'e1', now: 3 });
  l = addEntry(l, { bucketId: 'b2', amount: 100, note: '' }, { id: 'e2', now: 4 });
  const before = l;
  l = deleteBucket(l, 'b1');
  assert.deepEqual(l.buckets.map(b => b.id), ['b2']);
  assert.deepEqual(l.entries.map(e => e.id), ['e2']);
  assert.equal(boughtBuckets(l).length, 0);
  assert.equal(pickedBucket(l).id, 'b2');
  assert.equal(before.buckets.length, 2);
});

test('a jar can be marked bought before its goal', () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addEntry(l, { bucketId: 'b1', amount: 350, note: '' }, { id: 'e1', now: 2 });
  l = markBought(l, 'b1', 3);
  assert.deepEqual(boughtBuckets(l).map(b => b.id), ['b1']);
  assert.equal(savedIn(l, 'b1'), 350);
});
