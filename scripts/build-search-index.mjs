#!/usr/bin/env node
// Serializes the product search index for api/search.js, so the function loads
// it in ~1.5s on a cold start instead of rebuilding it (~6s). Run after
// split-products.mjs (needs public/data/search.json). Output is gitignored and
// regenerated on every Vercel build.
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { buildProductIndex, hydrateSearchData } from '../src/lib/search.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'api/_data')

const t = Date.now()
const products = hydrateSearchData(JSON.parse(readFileSync(resolve(root, 'public/data/search.json'), 'utf8')))
const json = JSON.stringify(buildProductIndex(products))
mkdirSync(outDir, { recursive: true })
writeFileSync(resolve(outDir, 'search-index.json'), json)
console.log(`search-index.json: ${products.length} products, ${(json.length / 1e6).toFixed(1)} MB, ${((Date.now() - t) / 1000).toFixed(1)}s`)
