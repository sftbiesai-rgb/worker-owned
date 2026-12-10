#!/usr/bin/env node
// Removes Shopify products that a store no longer sells. A product missing
// from the store's /products.json feed is checked on its own page; it is
// removed only if that page is gone (404/410) or now redirects away from
// any product (to a collection or the homepage).
//
// Usage: node scripts/prune-missing-shopify.mjs [--dry-run] ["Store Name" ...]
// Then: npm run build
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FILE = resolve(root, 'public/data/products.json')
const DRY = process.argv.includes('--dry-run')
const wanted = process.argv.slice(2).filter(a => !a.startsWith('--'))
const products = JSON.parse(readFileSync(FILE, 'utf8'))
const UA = 'Mozilla/5.0 (workerowned.info link check)'

const handleOf = (url) => { try { return new URL(url).pathname.match(/\/products\/([^/?#]+)/)?.[1] || null } catch { return null } }

const byStore = new Map()
for (const p of products) {
  if (!handleOf(p.url)) continue
  if (!byStore.has(p.store_name)) byStore.set(p.store_name, [])
  byStore.get(p.store_name).push(p)
}

async function handles(origin) {
  const set = new Set()
  for (let page = 1; page < 200; page++) {
    const res = await fetch(`${origin}/products.json?limit=250&page=${page}`, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`feed ${res.status}`)
    const { products: list = [] } = await res.json()
    if (!list.length) break
    for (const p of list) set.add(p.handle)
    await new Promise(r => setTimeout(r, 400))
  }
  return set
}

// 'dead' only when we're sure; anything odd (timeouts, 403, 5xx) is kept
async function pageState(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) })
    if (r.status === 404 || r.status === 410) return 'dead'
    if (r.ok && !/\/products\//.test(new URL(r.url).pathname)) return 'dead'
    return 'alive'
  } catch { return 'unknown' }
}

const remove = new Set()
for (const store of (wanted.length ? wanted : [...byStore.keys()])) {
  const ps = byStore.get(store)
  if (!ps) continue
  const origin = new URL(ps[0].url).origin
  let live
  try { live = await handles(origin) } catch (e) { console.log(`${store}: skipped (${e.message})`); continue }
  const missing = ps.filter(p => !live.has(handleOf(p.url)))
  if (!missing.length) continue
  let dead = 0, i = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < missing.length) {
      const p = missing[i++]
      if (await pageState(p.url) === 'dead') { remove.add(p); dead++ }
    }
  }))
  console.log(`${store}: ${missing.length} missing from feed, ${dead} pages gone`)
}

console.log(`${remove.size} products to remove${DRY ? ' (dry run)' : ''}`)
if (!DRY && remove.size) writeFileSync(FILE, JSON.stringify(products.filter(p => !remove.has(p))))
