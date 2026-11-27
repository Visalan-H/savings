import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, KEY, toBackup, readBackup } from '../src/store.js';
import { emptyLedger, addBucket, addEntry } from '../src/core.js';

const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};

test('a first open starts with an empty ledger', () => {
  assert.deepEqual(load(fakeStorage()), { ledger: emptyLedger(), problem: null });
});

test('what I save comes back after a reload', () => {
  const s = fakeStorage();
  const l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  save(s, l);
  assert.deepEqual(load(s), { ledger: l, problem: null });
});

test('damaged data is kept aside, never thrown away', () => {
  const s = fakeStorage({ [KEY]: '{not json' });
  const { ledger, problem } = load(s);
  assert.equal(problem, 'corrupt');
  assert.deepEqual(ledger, emptyLedger());
  assert.equal(s.map.get(KEY + '.corrupt'), '{not json');
});

test('readable data in the wrong shape counts as damaged', () => {
  const s = fakeStorage({ [KEY]: JSON.stringify({ buckets: 'nope' }) });
  assert.equal(load(s).problem, 'corrupt');
});

const sample = () => {
  let l = addBucket(emptyLedger(), { name: 'Bike', target: 40000 }, { id: 'b1', now: 1 });
  l = addBucket(l, { name: 'Phone', target: 20000 }, { id: 'b2', now: 2 });
  return addEntry(l, { bucketId: 'b1', amount: 200, note: 'x' }, { id: 'e1', now: 3 });
};

test('a backup file reads back as the same ledger with counts', () => {
  const l = sample();
  assert.deepEqual(readBackup(toBackup(l)), { ledger: l, buckets: 2, entries: 1 });
});

test('a file that is not JSON is not a backup', () => {
  assert.deepEqual(readBackup('hello'), { problem: 'not-backup' });
});

test('JSON in the wrong shape is not a backup', () => {
  assert.deepEqual(readBackup('{"buckets":"nope"}'), { problem: 'not-backup' });
  assert.deepEqual(readBackup('null'), { problem: 'not-backup' });
});

const rejected = fn => {
  const l = JSON.parse(toBackup(sample()));
  fn(l);
  assert.deepEqual(readBackup(JSON.stringify(l)), { problem: 'not-backup' });
};

test('a backup whose saving points to a missing jar is rejected', () => {
  rejected(l => { l.entries[0].bucketId = 'gone'; });
});

test('a backup with a bad amount is rejected', () => {
  for (const amount of [0, -5, 1.5, '200', null]) rejected(l => { l.entries[0].amount = amount; });
});

test('a backup with a bad target is rejected', () => {
  for (const target of [0, -1, 2.5, '100', null]) rejected(l => { l.buckets[0].target = target; });
});

test('a backup with a bad status, name, id, date or entry is rejected', () => {
  rejected(l => { l.buckets[0].status = 'gone'; });
  rejected(l => { delete l.buckets[1].name; });
  rejected(l => { delete l.buckets[1].id; });
  rejected(l => { l.entries[0].date = 'x'; });
  rejected(l => { l.entries[0] = null; });
});
