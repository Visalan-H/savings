import {
  activeBuckets, addBucket, addEntry, isReached, markBought, parseAmount, pickedBucket,
  quickAmounts, recentReasons, boughtBuckets, entriesNewestFirst, removeEntry, savedIn, updateEntry, backupDue, markBackedUp, updateBucket, deleteBucket,
} from './core.js';
import { load, save, toBackup, readBackup, KEY } from './store.js';

const JAR_COLOURS = [
  { fill: '#ef233c', text: '#000000' },
  { fill: '#2b2d42', text: '#ffffff' },
  { fill: '#8d99ae', text: '#141414' },
  { fill: '#d90429', text: '#ffffff' },
];
const UNDO_MS = 5000;

const inr = new Intl.NumberFormat('en-IN');
const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmt = n => '₹' + inr.format(n);
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const short = n => '₹' + compact.format(n);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pressed = on => `aria-pressed="${on}"`;
const fresh = () => ({ id: crypto.randomUUID(), now: Date.now() });

function when(t) {
  const startOf = d => new Date(new Date(d).toDateString()).getTime();
  const days = Math.round((startOf(Date.now()) - startOf(t)) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : dayFmt.format(t);
}

const loaded = load(localStorage);
let ledger = loaded.ledger;
let pickedId = pickedBucket(ledger)?.id ?? null;
let amount = '';
let note = '';
let typing = false;

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const toastEl = document.getElementById('toast');

function commit(next) {
  try {
    save(localStorage, next);
  } catch {
    toast('Could not save on this phone. Free some space and try again.');
    return false;
  }
  ledger = next;
  return true;
}

const bucket = id => ledger.buckets.find(b => b.id === id);
const picked = () => (bucket(pickedId)?.status === 'active' ? bucket(pickedId) : pickedBucket(ledger));
const share = b => Math.min(1, savedIn(ledger, b.id) / b.target);
const colourOf = b => JAR_COLOURS[ledger.buckets.indexOf(b) % JAR_COLOURS.length];

function jarHTML(b, on) {
  const c = colourOf(b);
  return `<button class="jar${isReached(ledger, b.id) ? ' full' : ''}" data-act="pick" data-id="${b.id}" ${pressed(on)}
      aria-label="${esc(b.name)}, ${fmt(savedIn(ledger, b.id))} of ${fmt(b.target)}" style="--jc:${c.fill};--jt:${c.text}">
    <span class="glass"><span class="liquid" style="--p:${share(b)}"></span><span class="jar-amt num${share(b) < 0.2 ? ' low' : ''}">${short(savedIn(ledger, b.id))}</span></span>
    <span class="jar-name">${esc(b.name)}</span><span class="jar-of num">of ${short(b.target)}</span></button>`;
}

const backupFoot = '<button class="ghost foot" data-act="backup-sheet">Backup and restore</button>';

const logItems = list => `<ul class="log">${list.map(e => `<li><button data-act="edit" data-id="${e.id}">
  <span>${esc(e.note || 'No reason given')}<small>${esc(bucket(e.bucketId).name)}, ${when(e.date)}</small></span><span class="amt num">+${fmt(e.amount)}</span></button></li>`).join('')}</ul>`;

function savingsHTML() {
  const all = entriesNewestFirst(ledger);
  return `<section aria-label="Recent savings"><h2>Last drops</h2>
    ${all.length ? logItems(all.slice(0, 8)) : '<p class="empty">Your savings show here. Pick a coin and drop it in.</p>'}
    ${all.length > 8 ? '<button class="ghost more" data-act="all">Show all</button>' : ''}</section>`;
}

function archiveHTML() {
  const bought = boughtBuckets(ledger);
  return bought.length ? `<section class="archive" aria-label="Archive"><h2>Archive</h2><ul class="log">${bought.map(b => `<li><button data-act="archive" data-id="${b.id}">
    <span>${esc(b.name)}<small>Saved ${fmt(savedIn(ledger, b.id))} of ${fmt(b.target)}, bought ${dateFmt.format(b.boughtAt)}</small></span></button></li>`).join('')}</ul></section>` : '';
}

function render() {
  const left = app.querySelector('.shelf')?.scrollLeft;
  const a = document.activeElement;
  const held = app.contains(a) && a.dataset.act ? { act: a.dataset.act, id: a.dataset.id, amount: a.dataset.amount } : null;
  draw();
  const shelf = app.querySelector('.shelf');
  if (shelf && left) shelf.scrollLeft = left;
  const same = held && [...app.querySelectorAll('[data-act]')].find(e => e.dataset.act === held.act && e.dataset.id === held.id && e.dataset.amount === held.amount);
  same?.focus({ preventScroll: true });
}

function draw() {
  const jars = activeBuckets(ledger);
  const b = picked();
  pickedId = b?.id ?? null;
  if (!jars.length) {
    app.innerHTML = ledger.buckets.length
      ? `<header class="head"><h1>Savings jars</h1></header>
        <button class="primary" data-act="new">Add a new jar</button>${archiveHTML()}${savingsHTML()}${backupFoot}`
      : `<header class="head"><h1>Savings jars</h1></header>
        <section class="first"><h2>Start with one jar</h2><p>Name something you want to buy and set its price. Every small saving drops into it.</p>
        <button class="primary" data-act="new">Add your first jar</button></section>${backupFoot}`;
    return;
  }
  const total = jars.reduce((t, x) => t + savedIn(ledger, x.id), 0);
  const coins = quickAmounts(ledger);
  const showField = typing || (amount !== '' && !coins.includes(Number(amount)));
  app.innerHTML = `
    <header class="head"><div><p>In your jars</p><p class="total num">${fmt(total)}</p></div><p>${jars.length} ${jars.length === 1 ? 'jar' : 'jars'}</p></header>
    <h1 class="sr">Savings jars</h1>
    ${backupDue(ledger, Date.now()) ? '<button class="nudge" data-act="backup-sheet">It has been over 30 days. Back up your savings.</button>' : ''}
    <div class="shelf" role="group" aria-label="Choose a jar">
      ${jars.map(x => jarHTML(x, x === b)).join('')}
      <button class="jar add" data-act="new"><span class="glass" aria-hidden="true">+</span><span class="jar-name">New jar</span></button>
    </div>
    <p class="status">${isReached(ledger, b.id)
      ? `<span><strong>${esc(b.name)}</strong>: Goal reached.</span><button class="bought" data-act="bought">Bought</button>`
      : `<span><strong class="num">${fmt(b.target - savedIn(ledger, b.id))}</strong> more fills ${esc(b.name)}</span>`}<button class="edit" data-act="jar">Edit jar</button></p>
    <div class="coins" role="group" aria-label="Pick an amount">
      ${coins.map(a => `<button class="coin num" data-act="coin" data-amount="${a}" ${pressed(!typing && String(a) === amount)}>${short(a)}</button>`).join('')}
      <button class="coin other" data-act="other" ${pressed(showField)}>Other</button></div>
    ${showField ? `<label><span class="sr">Amount in rupees</span><input id="amount" name="amount" class="field num" inputmode="numeric" autocomplete="off" placeholder="Amount in ₹…" value="${esc(amount)}"></label>` : ''}
    <label><span class="sr">Reason, optional</span><input id="note" name="note" class="field" autocomplete="off" list="reasons" placeholder="Reason (optional), e.g. cooked at home…" value="${esc(note)}"></label>
    <datalist id="reasons">${recentReasons(ledger, 6).map(r => `<option value="${esc(r)}">`).join('')}</datalist>
    <button class="drop" id="drop" data-act="drop"></button>
    ${savingsHTML()}${archiveHTML()}${backupFoot}`;
  updateDrop();
}

function updateDrop() {
  const btn = document.getElementById('drop');
  if (!btn) return;
  const b = picked(), n = parseAmount(amount);
  btn.disabled = !(n && b);
  btn.textContent = n ? `Drop ${fmt(n)} into ${b.name}` : 'Pick or type an amount';
}

let toastTimer;
function toast(message, undo) {
  toastEl.innerHTML = `<span>${esc(message)}</span>${undo ? '<button type="button" id="undo">Undo</button>' : ''}`;
  toastEl.hidden = false;
  if (undo) document.getElementById('undo').onclick = () => { toastEl.hidden = true; if (commit(undo)) render(); };
  armToast();
}
const armToast = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, UNDO_MS); };
for (const ev of ['focusin', 'pointerenter']) toastEl.addEventListener(ev, () => clearTimeout(toastTimer));
for (const ev of ['focusout', 'pointerleave']) toastEl.addEventListener(ev, () => { if (!toastEl.hidden) armToast(); });

function drop() {
  const b = picked(), n = parseAmount(amount);
  if (!n || !b) return;
  const before = ledger, wasFull = isReached(ledger, b.id);
  if (!commit(addEntry(ledger, { bucketId: b.id, amount: n, note }, fresh()))) return;
  amount = ''; note = ''; typing = false;
  render();
  toast(!wasFull && isReached(ledger, b.id) ? `${b.name}: goal reached` : `Dropped ${fmt(n)} into ${b.name}`, before);
}

function openSheet(html) {
  if (sheet.open) sheet.close();
  sheet.innerHTML = `<form class="sheet" novalidate>${html}</form>`;
  sheet.showModal();
  return sheet.querySelector('form');
}
sheet.addEventListener('click', ev => { if (ev.target === sheet) sheet.close(); });

function newJarSheet() {
  const form = openSheet(`<h2>New jar</h2>
    <label>What are you saving for?<input id="n-name" name="name" autocomplete="off" maxlength="40" placeholder="e.g. Laptop…"></label>
    <label>Price in ₹<input id="n-target" name="target" class="num" inputmode="numeric" autocomplete="off" placeholder="e.g. 60000…"></label>
    <p class="err" id="n-err" hidden>Give the jar a name and a price above zero.</p>
    <div class="acts"><button type="button" class="ghost" data-close>Cancel</button><button class="primary">Add jar</button></div>`);
  form.onsubmit = ev => {
    ev.preventDefault();
    const name = form.querySelector('#n-name').value.trim();
    const target = parseAmount(form.querySelector('#n-target').value);
    if (!name || !target) {
      form.querySelector('#n-err').hidden = false;
      form.querySelector(name ? '#n-target' : '#n-name').focus();
      return;
    }
    const { id, now } = fresh();
    if (!commit(addBucket(ledger, { name, target }, { id, now }))) return;
    pickedId = id;
    sheet.close();
    render();
    toast(`Added ${name}`);
  };
}

function jarSheet(id) {
  const b = bucket(id);
  const count = ledger.entries.filter(e => e.bucketId === id).length;
  const form = openSheet(`<h2>Edit jar</h2>
    <label>Name<input id="j-name" name="name" autocomplete="off" maxlength="40" value="${esc(b.name)}"></label>
    <label>Price in ₹<input id="j-target" name="target" class="num" inputmode="numeric" autocomplete="off" value="${b.target}"></label>
    <p class="err" id="j-err" hidden>Give the jar a name and a price above zero.</p>
    <button type="button" class="ghost" id="j-bought">Mark as bought</button>
    <div class="acts"><button type="button" class="danger" id="j-del">Delete</button><button type="button" class="ghost" data-close>Cancel</button><button class="primary">Save changes</button></div>`);
  const finish = (next, message) => {
    const before = ledger;
    if (!commit(next)) return;
    sheet.close();
    render();
    toast(message, before);
  };
  form.querySelector('#j-bought').onclick = () => finish(markBought(ledger, id, Date.now()), `${b.name} bought`);
  form.querySelector('#j-del').onclick = () =>
    finish(deleteBucket(ledger, id), count ? `Deleted ${b.name} and its ${count} ${count === 1 ? 'saving' : 'savings'}` : `Deleted ${b.name}`);
  form.onsubmit = ev => {
    ev.preventDefault();
    const name = form.querySelector('#j-name').value.trim();
    const target = parseAmount(form.querySelector('#j-target').value);
    if (!name || !target) {
      form.querySelector('#j-err').hidden = false;
      form.querySelector(name ? '#j-target' : '#j-name').focus();
      return;
    }
    if (!commit(updateBucket(ledger, id, { name, target }))) return;
    sheet.close();
    render();
    toast('Changes saved');
  };
}

const dayStamp = t => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function backupSheet(problem = false) {
  const form = openSheet(`<h2>Backup and restore</h2>
    <p>Backup saves a file with all your jars and savings. Restore replaces everything on this phone with a backup file.</p>
    <p class="err" ${problem ? '' : 'hidden'}>That file is not a savings backup. Your data is unchanged.</p>
    <input id="restore-file" type="file" accept=".json,application/json" hidden>
    <div class="acts"><button type="button" class="ghost" data-close>Close</button><button type="button" class="ghost" id="b-restore">Restore</button><button type="button" class="primary" id="b-save">Backup</button></div>`);
  form.querySelector('#b-save').onclick = () => {
    const now = Date.now();
    const next = markBackedUp(ledger, now);
    download(`savings-backup-${dayStamp(now)}.json`, toBackup(next));
    if (!commit(next)) return;
    sheet.close();
    render();
    toast('Backup file downloaded');
  };
  const input = form.querySelector('#restore-file');
  form.querySelector('#b-restore').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const found = readBackup(await file.text());
    if (found.problem) return backupSheet(true);
    confirmRestoreSheet(found);
  };
}

function confirmRestoreSheet({ ledger: incoming, buckets, entries }) {
  const form = openSheet(`<h2>Restore backup</h2>
    <p>This file has ${buckets} ${buckets === 1 ? 'jar' : 'jars'} and ${entries} ${entries === 1 ? 'saving' : 'savings'}. Replace everything on this phone?</p>
    <div class="acts"><button type="button" class="ghost" data-close>Cancel</button><button type="button" class="danger" id="b-replace">Replace</button></div>`);
  form.querySelector('#b-replace').onclick = () => {
    const before = ledger;
    if (!commit(incoming)) return;
    pickedId = pickedBucket(ledger)?.id ?? null;
    sheet.close();
    render();
    toast('Backup restored', before);
  };
}

function listSheet(title, list) {
  openSheet(`<h2>${title}</h2>${list.length ? logItems(list) : '<p class="empty">No savings yet.</p>'}
    <div class="acts"><button type="button" class="ghost" data-close>Close</button></div>`);
}

const allSheet = () => listSheet('All savings', entriesNewestFirst(ledger));

function archiveSheet(id) {
  const b = bucket(id);
  listSheet(`${esc(b.name)}, ${fmt(savedIn(ledger, id))} of ${fmt(b.target)}`, entriesNewestFirst(ledger, id));
}

function editSheet(entryId) {
  const e = ledger.entries.find(x => x.id === entryId);
  const choices = ledger.buckets.filter(x => x.status === 'active' || x.id === e.bucketId);
  let into = e.bucketId;
  const form = openSheet(`<h2>Edit saving</h2>
    <label>Amount in ₹<input id="e-amt" name="amount" class="num" inputmode="numeric" autocomplete="off" value="${e.amount}"></label>
    <div role="group" aria-labelledby="e-jar"><span class="empty" id="e-jar">Jar</span><div class="opts">${choices.map(x => `<button type="button" class="opt" data-into="${x.id}" ${pressed(x.id === into)}>${esc(x.name)}</button>`).join('')}</div></div>
    <label>Reason<input id="e-note" name="note" autocomplete="off" value="${esc(e.note)}" placeholder="Optional…"></label>
    <p class="err" id="e-err" hidden>Type an amount above zero.</p>
    <div class="acts"><button type="button" class="danger" id="e-del">Delete</button><button type="button" class="ghost" data-close>Cancel</button><button class="primary">Save changes</button></div>`);
  form.querySelectorAll('[data-into]').forEach(btn => btn.onclick = () => {
    into = btn.dataset.into;
    form.querySelectorAll('[data-into]').forEach(x => x.setAttribute('aria-pressed', x === btn));
  });
  form.querySelector('#e-del').onclick = () => {
    const before = ledger;
    if (!commit(removeEntry(ledger, e.id))) return;
    sheet.close();
    render();
    toast(`Deleted ${fmt(e.amount)} from ${bucket(e.bucketId).name}`, before);
  };
  form.onsubmit = ev => {
    ev.preventDefault();
    const n = parseAmount(form.querySelector('#e-amt').value);
    if (!n) { form.querySelector('#e-err').hidden = false; form.querySelector('#e-amt').focus(); return; }
    if (!commit(updateEntry(ledger, e.id, { amount: n, bucketId: into, note: form.querySelector('#e-note').value }))) return;
    sheet.close();
    render();
    toast('Changes saved');
  };
}

document.addEventListener('click', ev => {
  if (ev.target.closest('[data-close]')) return sheet.close();
  const btn = ev.target.closest('[data-act]');
  if (!btn) return;
  switch (btn.dataset.act) {
    case 'pick':
      if (btn.dataset.id === pickedId) return jarSheet(pickedId);
      pickedId = btn.dataset.id;
      break;
    case 'jar': return jarSheet(pickedId);
    case 'coin': amount = btn.dataset.amount; typing = false; break;
    case 'other': typing = true; amount = ''; render(); return document.getElementById('amount')?.focus();
    case 'drop': return drop();
    case 'new': return newJarSheet();
    case 'backup-sheet': return backupSheet();
    case 'edit': return editSheet(btn.dataset.id);
    case 'all': return allSheet();
    case 'archive': return archiveSheet(btn.dataset.id);
    case 'bought': {
      const b = picked(), before = ledger;
      if (!commit(markBought(ledger, b.id, Date.now()))) return;
      toast(`${b.name} bought`, before);
      break;
    }
    default: return;
  }
  render();
});

app.addEventListener('input', ev => {
  if (ev.target.id === 'amount') {
    ev.target.value = ev.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7);
    amount = ev.target.value;
  }
  if (ev.target.id === 'note') note = ev.target.value;
  updateDrop();
});

app.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && (ev.target.id === 'amount' || ev.target.id === 'note')) { ev.preventDefault(); drop(); }
});

window.addEventListener('storage', ev => {
  if (ev.key !== KEY) return;
  ledger = load(localStorage).ledger;
  render();
});

render();
navigator.storage?.persist?.();
if (loaded.problem) toast('Saved data looked damaged, so the app started fresh. A copy of the old data is kept.');
