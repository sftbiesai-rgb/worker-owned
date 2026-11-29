// Product search on the server: /api/search?q=coffee
// Loads search.json and the prebuilt index once per instance, then answers
// queries in milliseconds. Responses are cached at Vercel's edge per query, and
// the edge cache is cleared on every deploy.
import { readFileSync } from 'fs'
import { join } from 'path'
import { searchProducts, loadProductIndex, hydrateSearchData } from '../src/lib/search.js'

// Very broad queries ("shirt") can match tens of thousands of items; the page
// only ever shows the best ones, and filters work within this set.
const MAX_RESULTS = 5000

let state = null
function load() {
  if (state) return state
  const products = hydrateSearchData(JSON.parse(readFileSync(join(process.cwd(), 'public/data/search.json'), 'utf8')))
  const index = loadProductIndex(readFileSync(join(process.cwd(), 'api/_data/search-index.json'), 'utf8'))
  const stores = [...new Set(products.map(p => p.store_name))]
  const storeCount = new Set(products.map(p => p.store_url)).size
  state = { products, index, catalog: { count: products.length, storeCount, stores } }
  return state
}

export default function handler(req, res) {
  const { products, index, catalog } = load()

  // The page pings this when someone focuses the search box, so a cold
  // instance loads before the real query arrives. Never cache it.
  if (req.query.warm) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ ok: true })
  }

  const query = String(req.query.q || '').slice(0, 200)
  const all = searchProducts(query, products, index)
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400')
  res.status(200).json({ query, total: all.length, results: all.slice(0, MAX_RESULTS), catalog })
}
