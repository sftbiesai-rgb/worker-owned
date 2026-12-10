#!/usr/bin/env node
// Refreshes product image URLs for Shopify stores from their public
// /products.json feed. Stores re-upload photos under new file names and
// Shopify deletes the old files, so saved image URLs go 404 over time.
//
// Usage: node scripts/refresh-shopify-images.mjs "Verso Books" "Handwork — Ithaca's Artisan Cooperative"
//        (no names: every store whose product URLs look like Shopify /products/<handle>)
// Then: npm run build
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FILE = resolve(root, 'public/data/products.json')
const products = JSON.parse(readFileSync(FILE, 'utf8'))

const handleOf = (url) => { try { return new URL(url).pathname.match(/\/products\/([^/?#]+)/)?.[1] || null } catch { return null } }

const byStore = new Map()
for (const p of products) {
  if (!handleOf(p.url)) continue
  if (!byStore.has(p.store_name)) byStore.set(p.store_name, [])
  byStore.get(p.store_name).push(p)
}
const wanted = process.argv.slice(2)
const stores = wanted.length ? wanted : [...byStore.keys()]

async function isDead(url) {
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-0', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) })
    return r.status === 404 || r.status === 410
  } catch { return false }
}

async function feed(origin) {
  const images = new Map()
  for (let page = 1; page < 200; page++) {
    const res = await fetch(`${origin}/products.json?limit=250&page=${page}`, { headers: { 'User-Agent': 'Mozilla/5.0 (workerowned.info image refresh)' } })
    if (!res.ok) throw new Error(`${origin} page ${page}: ${res.status}`)
    const { products: list = [] } = await res.json()
    if (!list.length) break
    for (const p of list) if (p.images?.[0]?.src) images.set(p.handle, p.images[0].src)
    await new Promise(r => setTimeout(r, 400))
  }
  return images
}

let changed = 0
for (const store of stores) {
  const ps = byStore.get(store)
  if (!ps) { console.log(`${store}: no Shopify-style products`); continue }
  const origin = new URL(ps[0].url).origin
  let images
  try { images = await feed(origin) } catch (e) { console.log(`${store}: ${e.message}`); continue }
  // Only replace images that are actually dead: some stores list colour
  // variants as separate products with their own photos
  let n = 0, missing = 0
  const candidates = []
  for (const p of ps) {
    const src = images.get(handleOf(p.url))
    if (!src) { missing++; continue }
    if (src !== p.image) candidates.push([p, src])
  }
  let k = 0
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (k < candidates.length) {
      const [p, src] = candidates[k++]
      if (!p.image || await isDead(p.image)) { p.image = src; n++ }
    }
  }))
  changed += n
  console.log(`${store}: ${n} updated, ${missing} not in feed (of ${ps.length})`)
}

if (changed) writeFileSync(FILE, JSON.stringify(products))
console.log(`${changed} image URLs updated`)
