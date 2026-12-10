#!/usr/bin/env node
// Checks every featured product (homepage featured.json and category rows in
// featured-categories.json): the image must return real image bytes, and the
// product link must still open a page. Featured entries are copies, so an
// image fixed in products.json is synced in first (matched by product URL).
// Usage: node scripts/check-featured.mjs
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const read = f => JSON.parse(readFileSync(resolve(root, f), 'utf8'))
const latest = new Map(read('public/data/products.json').map(p => [p.url, p]))

const home = read('public/data/featured.json')
const cats = read('public/data/featured-categories.json')
const items = [...home.map(p => ['home', p]), ...Object.entries(cats).flatMap(([c, l]) => (Array.isArray(l) ? l : []).map(p => [c, p]))]

let synced = 0
for (const [, p] of items) {
  const cur = latest.get(p.url)
  if (cur?.image && cur.image !== p.image) { p.image = cur.image; synced++ }
}

async function image(url) {
  if (!url) return 'none'
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/*' }, signal: AbortSignal.timeout(12000) })
    const ct = r.headers.get('content-type') || ''
    const buf = r.ok ? new Uint8Array(await r.arrayBuffer()) : null
    if (!r.ok) return `HTTP ${r.status}`
    if (!ct.startsWith('image/')) return `not an image (${ct || 'no type'}, ${buf.length} bytes)`
    if (buf.length < 500) return `tiny (${buf.length} bytes)`
    return 'ok'
  } catch (e) { return `error ${e.name}` }
}
async function page(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) })
    r.body?.cancel()
    if (r.status === 404 || r.status === 410) return `HTTP ${r.status}`
    if (r.ok && new URL(r.url).pathname.replace(/\/$/, '') === '' ) return 'redirects to homepage'
    return r.ok ? 'ok' : `HTTP ${r.status} (maybe bot block)`
  } catch (e) { return `error ${e.name}` }
}

const problems = []
let i = 0
await Promise.all(Array.from({ length: 8 }, async () => {
  while (i < items.length) {
    const [where, p] = items[i++]
    const [img, link] = await Promise.all([image(p.image), page(p.url)])
    if (img !== 'ok' || link !== 'ok') problems.push({ where, store: p.store_name, title: p.title.slice(0, 60), img, link, url: p.url })
  }
}))

if (synced) {
  writeFileSync(resolve(root, 'public/data/featured.json'), JSON.stringify(home))
  writeFileSync(resolve(root, 'public/data/featured-categories.json'), JSON.stringify(cats))
}
console.log(`${items.length} featured products checked, ${synced} images synced from products.json`)
for (const x of problems) console.log(JSON.stringify(x))
console.log(`${problems.length} with problems`)
