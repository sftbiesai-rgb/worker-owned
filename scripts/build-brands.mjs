#!/usr/bin/env node
// Builds the brand pages' data (see scripts/brands.mjs):
//   public/data/brands/<slug>.json  products + stores for one brand
//   public/data/brands/index.json   every brand, for /brands and the prerender
// Runs in `npm run build` after split-products.
import { SECTIONS } from '../src/lib/categories.js'
import fs from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { BRANDS, BRAND_STORES, brandSlug } from './brands.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PER_PAGE = 48
const productsPath = resolve(root, 'public/data/products.json')
// products.json is gitignored: on Vercel the committed public/data/brands files are used as they are
if (!fs.existsSync(productsPath)) {
  console.log('products.json not found — skipping brands (using pre-built data files)')
  process.exit(0)
}
const raw = JSON.parse(fs.readFileSync(productsPath, 'utf8'))
const products = Array.isArray(raw) ? raw : raw.products
const directory = JSON.parse(fs.readFileSync(resolve(root, 'src/data/marketplace.json'), 'utf8'))
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// A brand shows under each site category that holds a real share of its products
const SECTION_SLUG = Object.fromEntries(SECTIONS.map(s => [s.sectionName, s.slug]))
function brandCats(list) {
  const n = new Map()
  for (const p of list) { const c = SECTION_SLUG[p.site_section]; if (c) n.set(c, (n.get(c) || 0) + 1) }
  const top = Math.max(...n.values())
  return SECTIONS.map(s => s.slug).filter(c => n.get(c) >= Math.max(3, top * 0.25, list.length * 0.1))
}

const PREFIX = /^(?:(?:Men's|Mens|Women's|Womens|Kids'|Kid's|Boys'|Girls'|Youth|Unisex|Toddler|Infant|Adult|Baby|Big Kids'|Little Kids')\s+)*/i
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const stores = new Set(BRAND_STORES)
const isFan = p => (p.tags || []).some(t => /^fan shop\b/i.test(t))
// Shooting and firearm gear stays off brand pages, like the gun brands themselves
const isShooting = p => (p.tags || []).some(t => /\bshooting\b|\bfirearm|\bammunition\b|\bgun accessories\b/i.test(t))
const pool = products.filter(p => stores.has(p.store_name) && p.available !== false && p.image && !isFan(p) && !isShooting(p))

// Team merch isn't always tagged "fan shop". Words that show up mostly in
// fan-shop titles (Broncos, Hawkeyes, Current) mark the rest; those go last.
const words = t => t.toLowerCase().match(/[a-z]{3,}/g) || []
const fanN = new Map(), otherN = new Map()
for (const p of products) {
  if (!stores.has(p.store_name)) continue
  const m = isFan(p) ? fanN : otherN
  for (const w of new Set(words(p.title))) m.set(w, (m.get(w) || 0) + 1)
}
const teamWords = new Set([...fanN].filter(([w, n]) => n >= 5 && (otherN.get(w) || 0) < n * 0.15).map(([w]) => w))
const teamish = (p, own = new Set()) => /\bUniversity\b|\bCollege\b| State\b/.test(p.title) || words(p.title).some(w => teamWords.has(w) && !own.has(w))

// Head noun = the kind of thing (Jacket, Boot, Tumbler), for variety
const kind = p => (p.title.replace(/\s*[-–(,].*$/, '').trim().split(/\s+/).pop() || '').toLowerCase().replace(/e?s$/, '')

function roundRobin(groups) {
  const qs = [...groups.values()].sort((a, b) => b.length - a.length)
  const out = []
  while (qs.some(q => q.length)) for (const q of qs) if (q.length) out.push(q.shift())
  return out
}

const outDir = resolve(root, 'public/data/brands')
fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })
const index = []

for (const b of BRANDS) {
  const names = [b.name, ...(b.also || [])]
  const re = new RegExp(`^(?:${names.map(esc).join('|')})(?:®|™)?(?=[\\s,]|$)`, 'i')
  const seen = new Set()
  const own = new Set(names.flatMap(words))  // the brand's own name never marks team merch
  const team = p => teamish(p, own)
  const matched = []
  for (const p of pool) {
    if (!re.test(p.title.replace(PREFIX, ''))) continue
    const key = p.title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    matched.push(p)
  }
  if (matched.length < 8) { console.warn(`brand ${b.name}: only ${matched.length} products, skipped`); continue }

  // Variety inside each store (one of each kind of thing in turn), then stores in turn
  const byStore = new Map()
  for (const p of matched) {
    if (!byStore.has(p.store_name)) byStore.set(p.store_name, new Map())
    const kinds = byStore.get(p.store_name)
    if (!kinds.has(kind(p))) kinds.set(kind(p), [])
    kinds.get(kind(p)).push(p)
  }
  const perStore = new Map([...byStore].map(([s, kinds]) => {
    const list = roundRobin(kinds)
    return [s, [...list.filter(p => !team(p)), ...list.filter(team)]]
  }))
  const mixed = roundRobin(perStore)
  const kids = p => /^(Baby|Toddler|Infant|Kids'|Kid's|Boys'|Girls'|Youth|Big Kids'|Little Kids')\b/i.test(p.title)
  // Adult products first (what most searches want), then kids', then team merch
  const picked = [...mixed.filter(p => !team(p) && !kids(p)), ...mixed.filter(p => !team(p) && kids(p)), ...mixed.filter(team)].slice(0, PER_PAGE).map(p => ({
    id: p.id, title: p.title, price: p.price, priceFrom: p.priceFrom, image: p.image, url: p.url,
    store_name: p.store_name, store_url: p.store_url, ownership_type: p.ownership_type, site_section: p.site_section,
  }))

  const storeList = [...perStore.keys()]
    .sort((x, y) => perStore.get(y).length - perStore.get(x).length)
    .map(name => {
      const d = directory.find(e => e.name === name) || {}
      return { name, slug: slugify(name), url: d.url, ownership_type: d.ownership_type, notes: d.notes }
    })

  const slug = brandSlug(b.name)
  fs.writeFileSync(resolve(outDir, `${slug}.json`), JSON.stringify({ name: b.name, slug, stores: storeList, products: picked }))
  index.push({ name: b.name, slug, cats: b.cats || brandCats(matched), ...(b.small && { small: true }), stores: storeList.map(s => s.name), image: picked[0].image })
}

index.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
fs.writeFileSync(resolve(outDir, 'index.json'), JSON.stringify(index))

console.log(`Brand pages: ${index.length} brands written`)
