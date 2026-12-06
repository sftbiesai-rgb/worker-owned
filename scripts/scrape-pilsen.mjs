#!/usr/bin/env node
/**
 * scrape-pilsen.mjs
 * Scraper for Pilsen Community Books (pilsencommunitybooks.com), a worker
 * co-op bookstore in Chicago.
 *
 * The webstore runs on Bookmanager, whose React shop reads a JSON API at
 * api.bookmanager.com/customer/. browse/get searches the whole in-print
 * catalog (11M titles); the "What's in store" filter (r: ["0xy"]) narrows it
 * to the books the store actually has on hand (~14K).
 *
 * The API returns 100 rows per call and won't page past offset ~5,174
 * (max_offset), so the catalog is fetched in slices: one per BISAC subject
 * (s), split again by binding (f) when a subject is too big. Rows don't
 * carry their subject, so the slice they came from supplies the subject tags.
 * A last pass by binding and by language catches books with no subject; a
 * slice still over the cap is read in each of the shop's sort orders (v).
 *
 * Usage:
 *   node scripts/scrape-pilsen.mjs              # scrape and merge into products.json
 *   node scripts/scrape-pilsen.mjs --dry-run    # show counts without writing
 *   node scripts/scrape-pilsen.mjs --merge-only # merge existing checkpoint
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PRODUCTS_FILE = join(__dirname, '..', 'public', 'data', 'products.json');
const MARKETPLACE_FILE = join(__dirname, '..', 'src', 'data', 'marketplace.json');
const CHECKPOINT_FILE = '/tmp/pilsen-scrape-checkpoint.json';
const DRY_RUN = process.argv.includes('--dry-run');
const MERGE_ONLY = process.argv.includes('--merge-only');

const API = 'https://api.bookmanager.com/customer/';
const SAN = '9916008';          // webstore name, from the page's window.san
const BM_STORE_ID = '323193';   // store/getSettings -> store_info.id
const SHOP = 'https://pilsencommunitybooks.com';
const STORE_ID = 179;
const STORE_NAME = 'Pilsen Community Books';
const PAGE = 100;               // API caps l at 100
const DELAY_MS = 400;

const sleep = ms => new Promise(r => setTimeout(r, ms));
let sessionId = null;

async function call(endpoint, params) {
  for (let i = 0; i < 3; i++) {
    try {
      const fd = new FormData();
      fd.append('uuid', 'workerowned-scraper');
      fd.append('store_id', BM_STORE_ID);
      if (sessionId) fd.append('session_id', sessionId);
      for (const [k, v] of Object.entries(params)) fd.append(k, v);
      const res = await fetch(`${API}${endpoint}?_cb=${SAN}`, { method: 'POST', body: fd });
      if (res.ok) {
        const data = await res.json();
        if (data.error) throw new Error(`${endpoint}: ${data.error}`);
        return data;
      }
      console.log(`  (HTTP ${res.status}, retry ${i + 1}/3)`);
    } catch (err) {
      if (i === 2) throw err;
      console.log(`  (retry ${i + 1}/3 after ${err.message})`);
    }
    await sleep(3000 * (i + 1));
  }
  throw new Error(`${endpoint} failed`);
}

// Filter values are JSON-encoded, as the shop's own browse page sends them.
function browse(filters, o) {
  const base = { b: [], s: [], n: [], d: [], f: [], a: [], c: [], g: [], j: [], r: ['0xy'], o, l: PAGE, t: '', k: '' };
  const params = {};
  for (const [k, v] of Object.entries({ ...base, ...filters })) params[k] = JSON.stringify(v);
  return call('browse/get', params);
}

const byId = new Map();   // eisbn -> { row, subjects:Set }
let maxOffset = 5100;

// Fetch every page of one slice. Returns the slice's row_count.
async function fetchSlice(label, filters, subject) {
  let total = 0;
  for (let o = 0; ; o += PAGE) {
    if (o > maxOffset) { console.log(`  ${label}: hit the offset cap at ${o} of ${total}`); break; }
    const d = await browse(filters, o);
    total = Number(d.row_count) || 0;
    if (d.max_offset) maxOffset = Number(d.max_offset);
    for (const row of d.rows || []) {
      const e = byId.get(row.eisbn) || { row, subjects: new Set() };
      if (subject) e.subjects.add(subject);
      byId.set(row.eisbn, e);
    }
    await sleep(DELAY_MS);
    if (!d.rows?.length || o + PAGE >= total) break;
  }
  console.log(`  ${label}: ${total} (${byId.size} unique so far)`);
  return total;
}

const realKeys = list => (list || []).filter(x => x.k !== '--' && Number(x.c) > 0);

async function scrape() {
  sessionId = (await call('session/get', {})).session_id;
  const first = await browse({}, 0);
  const expected = Number(first.row_count);
  const fi = first.filter_info;
  const subjects = realKeys(fi.bisac36);
  const bindings = realKeys(fi.binding);
  const languages = [...new Map(realKeys(fi.language).map(x => [x.k, x])).values()];
  console.log(`${expected} titles in store, ${subjects.length} subjects, ${bindings.length} bindings`);

  for (const s of subjects) {
    if (Number(s.c) <= maxOffset + PAGE) {
      await fetchSlice(`subject ${s.k} (${s.e})`, { s: [s.k] }, s.k);
      continue;
    }
    for (const b of bindings) await fetchSlice(`subject ${s.k} / ${b.k}`, { s: [s.k], f: [b.k] }, s.k);
  }
  // Books with no subject: sweep by binding and language.
  for (const b of bindings) {
    if (Number(b.c) <= maxOffset + PAGE) { await fetchSlice(`binding ${b.k}`, { f: [b.k] }); continue; }
    for (const l of languages) await sweep(`binding ${b.k} / ${l.k}`, { f: [b.k], g: [l.k] });
  }
  return expected;
}

async function sweep(label, filters) {
  const d = await browse(filters, 0);
  if (Number(d.row_count) <= maxOffset + PAGE) return fetchSlice(label, filters);
  // Too big to page through: read the first ~5,200 in each of the shop's sort
  // orders. Different orders reach different books, and together they cover it.
  console.log(`  ${label}: ${d.row_count}, reading it in each sort order`);
  for (const v of ['popularity', 'date', 'title', 'author']) await fetchSlice(`${label} / sort ${v}`, { ...filters, v });
}

// ---------- formatting ----------

const SUBJECT_TAGS = {
  fic: ['subject-fiction'], poe: ['poetry', 'subject-fiction'], dra: ['subject-fiction'],
  his: ['subject-history'], pol: ['subject-political'], phi: ['subject-philosophy'],
  bus: ['subject-economics'], bio: ['subject-biography'], soc: ['nonfiction'],
  sci: ['science'], nat: ['nature'], cki: ['cookbooks'], hea: ['health'], sel: ['self-help'],
  tru: ['true-crime'], cgn: ['graphic novel'], juv: ['children'], jnf: ['children'],
  yaf: ['young adult'], yan: ['young adult'], lco: ['subject-fiction'], lit: ['nonfiction'],
  art: ['nonfiction'], mus: ['nonfiction'], rel: ['nonfiction'], psy: ['nonfiction'],
  edu: ['nonfiction'], law: ['nonfiction'], tra: ['nonfiction'], fam: ['nonfiction'],
  per: ['nonfiction'], pho: ['nonfiction'], arc: ['nonfiction'], lan: ['nonfiction'],
};

function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();
}

function format(e, storeEntry) {
  const r = e.row;
  const inStore = (r.available || []).filter(a => Number(a.onhand) > 0);
  if (!inStore.length || r.is_giftcard) return null;
  // No cover on file: Bookmanager would serve its "no cover" placeholder, so skip the book.
  if (!r.cover_image_cache) return null;
  // Prefer the new copy; a used-only book is priced at its used price.
  const offer = inStore.find(a => !a.used) || inStore[0];
  const price = parseFloat(offer.row_price || offer.price);
  if (!(price > 0)) return null;

  const title = decode(r.title) + (r.subtitle ? `: ${decode(r.subtitle)}` : '');
  const author = decode(r.authors?.[0]?.name);
  const tags = ['books'];
  const binding = (r.binding || '').toLowerCase();
  if (binding.includes('paperback')) tags.push('book - paperback');
  else if (binding.includes('hardcover')) tags.push('book - hardcover');
  else if (binding) tags.push(binding);
  for (const s of e.subjects) for (const t of SUBJECT_TAGS[s] || []) if (!tags.includes(t)) tags.push(t);
  if (/manga/i.test(`${r.title} ${r.series || ''}`)) tags.push('manga');
  const aud = r.audience || '';
  if (/ages (12|13|14)\+|ages 1[2-7]/i.test(aud) && !tags.includes('young adult')) tags.push('young adult');
  else if (/ages [0-9]-|ages [0-9]\+|ages 10-|ages 11-/i.test(aud) && !tags.includes('children')) tags.push('children');
  if (inStore.every(a => a.used)) tags.push('used');
  if ((r.language || '').toLowerCase().startsWith('sp')) tags.push('spanish');

  return {
    id: `${STORE_ID}-pilsen-${r.eisbn}`,
    title: author ? `${author}/${title}` : title,
    price: price.toFixed(2),
    available: true,
    image: `https://cdn1.bookmanager.com/i/n?b=${r.eisbn}&cb=${r.cover_image_cache}`,
    url: `${SHOP}/item/${r.eisbn}`,
    store_name: STORE_NAME,
    store_url: storeEntry.url,
    ownership_type: storeEntry.ownership_type,
    site_section: 'Books',
    tags,
  };
}

async function main() {
  const marketplace = JSON.parse(readFileSync(MARKETPLACE_FILE, 'utf8'));
  const storeEntry = marketplace.find(e => e.name === STORE_NAME);
  if (!storeEntry) { console.error(`${STORE_NAME} not found in marketplace.json`); process.exit(1); }

  let expected;
  if (MERGE_ONLY) {
    if (!existsSync(CHECKPOINT_FILE)) { console.error(`No checkpoint at ${CHECKPOINT_FILE}`); process.exit(1); }
    const cp = JSON.parse(readFileSync(CHECKPOINT_FILE, 'utf8'));
    for (const e of cp.items) byId.set(e.row.eisbn, { row: e.row, subjects: new Set(e.subjects) });
    expected = cp.expected;
    console.log(`Loaded checkpoint: ${byId.size} titles`);
  } else {
    expected = await scrape();
    writeFileSync(CHECKPOINT_FILE, JSON.stringify({
      expected, timestamp: new Date().toISOString(),
      items: [...byId.values()].map(e => {
        const { description, bio, ...row } = e.row;   // drop the bulky blurbs
        return { row, subjects: [...e.subjects] };
      }),
    }));
  }

  // The store's count lists a title twice when it has both a new and a used
  // copy, but browse returns the title once, so count those twice here too.
  const entries = [...byId.values()].reduce((n, e) => {
    const av = e.row.available || [];
    return n + (av.some(a => a.used) && av.some(a => !a.used) ? 2 : 1);
  }, 0);
  const coverage = entries / expected;
  console.log(`\nFetched ${byId.size} titles, ${entries} of ${expected} in-store listings (${(coverage * 100).toFixed(1)}%)`);

  const storeProducts = [...byId.values()].map(e => format(e, storeEntry)).filter(Boolean);
  console.log(`${storeProducts.length} priced and on hand`);

  if (DRY_RUN) {
    for (const p of storeProducts.slice(0, 8)) console.log(`  - ${p.title} | $${p.price} | ${p.tags.join(', ')}`);
    console.log('Dry run, not writing');
    return;
  }
  // Refuse to replace the store on a partial scrape (blocked, API change)
  if (coverage < 0.9 || storeProducts.length < 5000) {
    console.error(`\nABORTING MERGE: coverage ${(coverage * 100).toFixed(1)}%, ${storeProducts.length} products. Checkpoint at ${CHECKPOINT_FILE}.`);
    process.exit(1);
  }

  const existing = JSON.parse(readFileSync(PRODUCTS_FILE, 'utf8'));
  const nonStore = existing.filter(p => p.store_name !== STORE_NAME);
  const final = [...nonStore, ...storeProducts];
  writeFileSync(PRODUCTS_FILE, JSON.stringify(final));
  console.log(`\nWrote ${final.length} products (${storeProducts.length} ${STORE_NAME}, ${nonStore.length} other stores)`);
}

main().catch(err => { console.error('Fatal error:', err); process.exit(1); });
