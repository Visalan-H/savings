import { emptyLedger } from './core.js';

export const KEY = 'savings.v1';

const looksLikeLedger = v =>
  v && v.version === 1 && Array.isArray(v.buckets) && Array.isArray(v.entries) && v.settings && typeof v.settings === 'object';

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
  if (!looksLikeLedger(ledger)) return { problem: 'not-backup' };
  return { ledger, buckets: ledger.buckets.length, entries: ledger.entries.length };
}

export function save(storage, ledger) {
  storage.setItem(KEY, JSON.stringify(ledger));
}
