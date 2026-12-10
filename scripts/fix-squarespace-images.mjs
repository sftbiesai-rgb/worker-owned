#!/usr/bin/env node
// Squarespace image URLs saved without their filename (ending in "/") load
// nothing. Re-reads each product page's og:image to get the full address.
// Usage: node scripts/fix-squarespace-images.mjs   Then: npm run build
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public/data/products.json')
const products = JSON.parse(readFileSync(FILE, 'utf8'))
const bad = products.filter(p => p.image && /squarespace/.test(p.image) && p.image.endsWith('/'))
let fixed = 0
for (const p of bad) {
  try {
    const html = await fetch(p.url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) }).then(r => r.text())
    const og = html.match(/property="og:image" content="([^"]+)"/)?.[1]
    if (og) { p.image = og.replace(/^http:/, 'https:').replace(/\?format=\d+w$/, '?format=500w'); fixed++ }
    else console.log('no og:image', p.url)
  } catch (e) { console.log('failed', p.url, e.message) }
}
if (fixed) writeFileSync(FILE, JSON.stringify(products))
console.log(`${fixed} of ${bad.length} fixed`)
