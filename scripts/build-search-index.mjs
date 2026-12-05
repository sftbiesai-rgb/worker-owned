#!/usr/bin/env node
// Serializes the product search index for api/search.js, so a cold start loads
// it instead of rebuilding it (~6s). Writes two files to api/_data (gitignored,
// regenerated on every Vercel build):
//   search-index.v8    binary snapshot, loads in ~1.6s (see src/lib/searchSnapshot.js)
//   search-index.json  fallback if the snapshot can't be used, loads in ~4.5s
// Run after split-products.mjs (needs public/data/search.json).
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { buildProductIndex, hydrateSearchData, searchProducts } from '../src/lib/search.js'
import { serializeProductIndex, deserializeProductIndex } from '../src/lib/searchSnapshot.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'api/_data')

const t = Date.now()
const products = hydrateSearchData(JSON.parse(readFileSync(resolve(root, 'public/data/search.json'), 'utf8')))
const index = buildProductIndex(products)
const json = JSON.stringify(index)
const snap = serializeProductIndex(index)

// Fail the build rather than ship a snapshot that answers differently
const restored = deserializeProductIndex(snap)
if (!restored) throw new Error('search-index.v8: snapshot did not load back')
for (const q of ['socks', 'shirt', 'coffee', 'board game', 'levis jeans', 'chocolate coins', 'mens boots']) {
  const a = searchProducts(q, products, index).map(p => p.url).join('\n')
  const b = searchProducts(q, products, restored).map(p => p.url).join('\n')
  if (a !== b) throw new Error(`search-index.v8: results differ from the live index for "${q}"`)
}

mkdirSync(outDir, { recursive: true })
writeFileSync(resolve(outDir, 'search-index.json'), json)
writeFileSync(resolve(outDir, 'search-index.v8'), snap)
console.log(`search index: ${products.length} products, json ${(json.length / 1e6).toFixed(1)} MB, v8 ${(snap.length / 1e6).toFixed(1)} MB, ${((Date.now() - t) / 1000).toFixed(1)}s`)
