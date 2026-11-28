export const AMOUNT_MAX = 9999999;
const DEFAULT_COINS = [50, 100, 200, 500];
const COIN_MAX = 5000;

export const emptyLedger = () => ({
  version: 1,
  buckets: [],
  entries: [],
  settings: { lastBucketId: null, lastBackupAt: null },
});

export function parseAmount(text) {
  const digits = String(text).trim().replace(/^₹/, '').replace(/,/g, '').trim();
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 && n <= AMOUNT_MAX ? n : null;
}

function checkAmount(n) {
  if (!Number.isInteger(n) || n <= 0 || n > AMOUNT_MAX) throw new RangeError(`Bad amount: ${n}`);
}

function checkActiveBucket(l, id) {
  if (bucketById(l, id)?.status !== 'active') throw new RangeError(`No active bucket: ${id}`);
}

const bucketById = (l, id) => l.buckets.find(b => b.id === id);

function cleanName(name) {
  const clean = String(name).trim();
  if (!clean) throw new RangeError('Bucket needs a name');
  return clean;
}

export function addBucket(l, { name, target }, { id, now }) {
  const clean = cleanName(name);
  checkAmount(target);
  const bucket = { id, name: clean, target, status: 'active', createdAt: now, boughtAt: null };
  return { ...l, buckets: [...l.buckets, bucket] };
}

export function addEntry(l, { bucketId, amount, note }, { id, now }) {
  checkAmount(amount);
  checkActiveBucket(l, bucketId);
  const entry = { id, bucketId, amount, note: String(note).trim(), date: now };
  return { ...l, entries: [...l.entries, entry], settings: { ...l.settings, lastBucketId: bucketId } };
}

export function updateEntry(l, id, { amount, bucketId, note }) {
  checkAmount(amount);
  if (!bucketById(l, bucketId)) throw new RangeError(`No bucket: ${bucketId}`);
  return { ...l, entries: l.entries.map(e => (e.id === id ? { ...e, amount, bucketId, note: String(note).trim() } : e)) };
}

export const removeEntry = (l, id) => ({ ...l, entries: l.entries.filter(e => e.id !== id) });

export function updateBucket(l, id, { name, target }) {
  const clean = cleanName(name);
  checkAmount(target);
  return { ...l, buckets: l.buckets.map(b => (b.id === id ? { ...b, name: clean, target } : b)) };
}

export const deleteBucket = (l, id) => ({
  ...l,
  buckets: l.buckets.filter(b => b.id !== id),
  entries: l.entries.filter(e => e.bucketId !== id),
});

export const markBought = (l, bucketId, now) => ({
  ...l,
  buckets: l.buckets.map(b => (b.id === bucketId ? { ...b, status: 'bought', boughtAt: now } : b)),
});

export const savedIn = (l, bucketId) =>
  l.entries.reduce((total, e) => (e.bucketId === bucketId ? total + e.amount : total), 0);

export function isReached(l, bucketId) {
  const b = bucketById(l, bucketId);
  return b.status === 'active' && savedIn(l, bucketId) >= b.target;
}

export const activeBuckets = l => l.buckets.filter(b => b.status === 'active');

export const boughtBuckets = l => l.buckets.filter(b => b.status === 'bought').sort((a, b) => b.boughtAt - a.boughtAt);

export const entriesNewestFirst = (l, bucketId) =>
  l.entries.filter(e => bucketId === undefined || e.bucketId === bucketId).sort((a, b) => b.date - a.date);

export function pickedBucket(l) {
  const active = activeBuckets(l);
  return active.find(b => b.id === l.settings.lastBucketId) ?? active[0] ?? null;
}

function mostUsed(values, n) {
  const seen = new Map();
  values.forEach((v, i) => seen.set(v, { count: (seen.get(v)?.count ?? 0) + 1, last: i }));
  return [...seen]
    .sort(([, a], [, b]) => b.count - a.count || b.last - a.last)
    .slice(0, n)
    .map(([v]) => v);
}

const byDate = l => [...l.entries].sort((a, b) => a.date - b.date);

export function quickAmounts(l) {
  const coins = mostUsed(byDate(l).map(e => e.amount).filter(a => a <= COIN_MAX), 4);
  for (const d of DEFAULT_COINS) if (coins.length < 4 && !coins.includes(d)) coins.push(d);
  return coins.sort((a, b) => a - b);
}

const BACKUP_DAYS = 30;

export function backupDue(l, now) {
  if (!l.buckets.length) return false;
  const since = l.settings.lastBackupAt ?? Math.min(...l.buckets.map(b => b.createdAt));
  return now - since > BACKUP_DAYS * 864e5;
}

export const markBackedUp = (l, now) => ({ ...l, settings: { ...l.settings, lastBackupAt: now } });

export const recentReasons = (l, n) => mostUsed(byDate(l).map(e => e.note).filter(Boolean), n);
