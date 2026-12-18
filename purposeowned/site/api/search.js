// Product search on the server: /api/search?q=coffee&limit=20
// For the browser extension (the site itself searches in the browser).
// Loads search.json and builds the index once per instance, then answers
// queries in milliseconds. Responses are cached at Vercel's edge per query.
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { hydrateProducts } from '../src/lib/utils.js'
import { buildProductIndex, searchProducts } from '../src/lib/search.js'

const TYPE_LABELS = { B: 'B Corp', F: 'Benefit Corp', P: 'Purpose Pledge', S: 'Purpose Trust-Owned', W: 'Steward-Owned', '1': '100% for Purpose' }

// Next to this file, not the working folder: on Vercel the site sits in a
// subfolder (purposeowned/site) of the function's files
const DATA = fileURLToPath(new URL('../public/data/search.json', import.meta.url))

let state = null
function load() {
  if (state) return state
  const products = hydrateProducts(JSON.parse(readFileSync(DATA, 'utf8')))
  state = { products, index: buildProductIndex(products, { withStore: true }) }
  return state
}

// Load when the instance starts, not on the first request
load()

// The fields the extension reads, with the same names workerowned uses
function shape(p) {
  return {
    title: p.title,
    url: p.url,
    image: p.image,
    price: p.price,
    store_name: p.store_name,
    store_url: p.store_url,
    ownership_type: (p.ownership_types || []).map(t => TYPE_LABELS[t]).filter(Boolean).join(', '),
    site_section: p.industry,
    tags: (p.tags || []).slice(0, 12),
    available: p.available,
  }
}

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.query.warm) {
    load()
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ ok: true })
  }
  const { products, index } = load()
  const query = String(req.query.q || '').slice(0, 200)
  const all = searchProducts(query, products, index)
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50)
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400')
  res.status(200).json({ query, total: all.length, results: all.slice(0, limit).map(shape) })
}
