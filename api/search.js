// Product search on the server: /api/search?q=coffee
// Loads search.json and the prebuilt index once per instance, then answers
// queries in milliseconds. Responses are cached at Vercel's edge per query, and
// the edge cache is cleared on every deploy.
import { readFileSync } from 'fs'
import { join } from 'path'
import { searchProducts, loadProductIndex, hydrateSearchData } from '../src/lib/search.js'
import { buildStoreNames, searchWithStores } from '../src/lib/storeSearch.js'
import { deserializeProductIndex } from '../src/lib/searchSnapshot.js'

// Very broad queries ("shirt") can match tens of thousands of items; the page
// only ever shows the best ones, and filters work within this set.
const MAX_RESULTS = 5000

let state = null
function load() {
  if (state) return state
  const products = hydrateSearchData(JSON.parse(readFileSync(join(process.cwd(), 'public/data/search.json'), 'utf8')))
  // Binary snapshot loads ~3x faster; the JSON index is the fallback
  let index = null
  try { index = deserializeProductIndex(readFileSync(join(process.cwd(), 'api/_data/search-index.v8'))) } catch { /* missing */ }
  if (!index) {
    console.warn('search: v8 snapshot unusable, loading JSON index')
    index = loadProductIndex(readFileSync(join(process.cwd(), 'api/_data/search-index.json'), 'utf8'))
  }
  const stores = [...new Set(products.map(p => p.store_name))]
  const storeCount = new Set(products.map(p => p.store_url)).size
  const companies = JSON.parse(readFileSync(join(process.cwd(), 'src/data/marketplace.json'), 'utf8')).map(c => c.name)
  const storeNames = buildStoreNames(products, companies)
  state = { products, index, storeNames, catalog: { count: products.length, storeCount, stores } }
  return state
}

// Load when the instance starts, not on the first request, so an instance
// Vercel starts ahead of time ("prewarmed") is ready before anyone searches.
load()

export default function handler(req, res) {
  const { products, index, storeNames, catalog } = load()

  // The page pings this when someone focuses the search box, so a cold
  // instance loads before the real query arrives. Never cache it.
  if (req.query.warm) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ ok: true })
  }

  const query = String(req.query.q || '').slice(0, 200)
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400')
  // The browser extension asks for a handful of results (?limit=20) and
  // doesn't need the catalog summary.
  const limit = parseInt(req.query.limit, 10)
  if (limit > 0) {
    const all = searchProducts(query, products, index)
    return res.status(200).json({ query, total: all.length, results: all.slice(0, Math.min(limit, 50)) })
  }
  const { results, stores } = searchWithStores(query, products, index, storeNames)
  res.status(200).json({ query, total: results.length, results: results.slice(0, MAX_RESULTS), stores: stores.map(s => s.name), catalog })
}
