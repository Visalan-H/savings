import { emptyLedger } from './core.js';

export const KEY = 'savings.v1';

const looksLikeLedger = v =>
  v && v.version === 1 && Array.isArray(v.buckets) && Array.isArray(v.entries) && v.settings && typeof v.settings === 'object';

const wholeAbove0 = n => Number.isInteger(n) && n > 0;
const text = s => typeof s === 'string' && s !== '';

const validBackup = v => {
  if (!looksLikeLedger(v)) return false;
  const ids = new Set();
  for (const b of v.buckets) {
    if (!b || !text(b.id) || !text(b.name) || !wholeAbove0(b.target) || (b.status !== 'active' && b.status !== 'bought')) return false;
    ids.add(b.id);
  }
  return v.entries.every(e => e && text(e.id) && ids.has(e.bucketId) && wholeAbove0(e.amount) && Number.isFinite(e.date));
};

const parseOrNull = raw => {
  try { return JSON.parse(raw); } catch { return null; }
};

export function load(storage) {
  const raw = storage.getItem(KEY);
  if (raw === null) return { ledger: emptyLedger(), problem: null };
  const parsed = parseOrNull(raw);
  if (looksLikeLedger(parsed)) return { ledger: parsed, problem: null };
  storage.setItem(KEY + '.corrupt', raw);
  return { ledger: emptyLedger(), problem: 'corrupt' };
}

export const toBackup = ledger => JSON.stringify(ledger);

export function readBackup(text) {
  const ledger = parseOrNull(text);
  if (!validBackup(ledger)) return { problem: 'not-backup' };
  return { ledger, buckets: ledger.buckets.length, entries: ledger.entries.length };
}

export function save(storage, ledger) {
  storage.setItem(KEY, JSON.stringify(ledger));
}
