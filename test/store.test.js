import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, KEY } from '../src/store.js';
import { emptyLedger, addBucket } from '../src/core.js';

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
