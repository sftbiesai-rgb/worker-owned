// Matching logic for the extension: turns a product seen on some store into
// workerowned.info search queries and scores the results. No Chrome APIs here,
// so scripts/test-extension-match.mjs can run it in Node.
//
// The site's search requires every query word to match, so queries start
// specific and get shorter until something comes back.

export const SITE = 'https://www.workerowned.info'

// Score thresholds (0-1), tuned with scripts/test-extension-match.mjs
export const STRONG = 0.6 // badge blinks, click opens the item
export const WEAK = 0.3 // shown in the popup as alternatives

// Words that say nothing about what the item is
const STOP = new Set(`a an and the of for with in on to by from at or is
  new pack set count ct oz fl lb lbs g kg ml l inch in ft cm mm size sizes
  pcs piece pieces each per bundle value premium quality best great perfect gift ideal
  men mens women womens unisex adult adults kid kids boy boys girl girls youth toddler baby
  black white gray grey red blue green navy brown beige pink purple yellow orange
  small medium large xl xxl xs
  amazon exclusive basics edition official authentic genuine original
  novel paperback hardcover hardback kindle audiobook audio cd vinyl lp dvd blu ray bluray
  book books`.split(/\s+/).filter(Boolean))

export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 3 && w.endsWith('es') && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

const SIZE_TOKEN = /^\d+(\.\d+)?(oz|lb|lbs|g|kg|ml|l|ct|pk|pack|in|ft|cm|mm|x)?$/

export function tokens(s) {
  return normalize(s).split(' ')
    .filter(w => w && !STOP.has(w) && !SIZE_TOKEN.test(w) && w.length > 1)
    .map(stem)
}

// The part of a store title that names the item: drop parentheticals and the
// list of features most retailers tack on after a comma, dash or pipe.
export function cleanTitle(title, brand) {
  let t = String(title || '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Keep the first segment if it's descriptive enough on its own, skipping a
  // leading segment that's just the brand or artist ("Taylor Swift - Lover")
  const b = new Set(brandTokens(brand))
  const segs = t.split(/\s+[|–—-]\s+|,\s+|:\s+/)
  const seg = segs.find(s => { const ws = tokens(s); return ws.length && !ws.every(w => b.has(w)) })
  if (seg && tokens(seg).length >= 2) t = seg
  return t
}

function brandTokens(brand) {
  const b = normalize(brand)
    .replace(/^(visit the|brand|by)\s+/, '')
    .replace(/\s+store$/, '')
  return tokens(b)
}

// --- "Same kind of thing" swaps (coffee, socks...) ---

export function detectSwap(product, swapTypes = []) {
  const hay = normalize([product.title, ...(product.categories || [])].join(' '))
  for (const row of swapTypes) {
    if (!new RegExp(row.match, 'i').test(hay)) continue
    if (row.exclude && new RegExp(row.exclude, 'i').test(normalize(product.title))) continue
    return row
  }
  return null
}

// Most specific first: all kept attributes + type, then fewer, then type alone
export function swapQueries(product, row) {
  const title = ' ' + normalize(product.title) + ' '
  const attrs = (row.keep || []).filter(k => title.includes(' ' + normalize(k) + ' '))
  const base = row.query || ''
  const qs = []
  const add = (q) => { q = q.trim().replace(/\s+/g, ' '); if (q && !qs.includes(q)) qs.push(q) }
  for (let n = Math.min(attrs.length, 3); n >= 0; n--) add([...attrs.slice(0, n), base].join(' '))
  if (!base && attrs.length) add(attrs[0])
  return qs
}

// --- "Same item" matching ---

export function itemQueries(product) {
  const core = tokens(cleanTitle(product.title, product.brand))
  const brand = brandTokens(product.brand)
  const coreNoBrand = core.filter(w => !brand.includes(w))
  const qs = []
  const add = (ws) => { const q = ws.join(' ').trim(); if (q && !qs.includes(q)) qs.push(q) }
  if (brand.length) add([...brand, ...coreNoBrand.slice(0, 4)])
  add(coreNoBrand.slice(0, 5))
  add(coreNoBrand.slice(0, 3))
  if (brand.length) add([...brand, ...coreNoBrand.slice(0, 2)])
  return qs
}

// Words that name a kind of thing rather than the thing itself. Sharing them
// ("board game", "running shoe") says little, so they count for less.
const GENERIC = new Set(`game board card puzzle toy shoe sneaker boot sandal shirt tshirt tee
  jacket coat pant jean short sock hat cap glove bag backpack bottle cup mug tumbler
  kit tool set case cover box bar original classic scent edition deluxe collection
  series volume vol part record album soundtrack movie film season complete player
  running hiking walking training indoor outdoor sleeve long fit regular pocket
  crew fleece sweater hoodie dress top cotton wool organic natural`.split(/\s+/).filter(Boolean).map(stem))
const weight = (w) => (GENERIC.has(w) ? 0.3 : 1)
const sumWeights = (ws) => [...ws].reduce((s, w) => s + weight(w), 0)

// How well a search result matches the product: weighted share of the
// product's title words found in the result title (and vice versa), plus a
// bonus when the brand (or a book's author) shows up in the result.
export function scoreResult(product, result) {
  const want = new Set(tokens(cleanTitle(product.title, product.brand)))
  // Brand words not already in the title, e.g. the author of a book
  const extraBrand = brandTokens(product.brand).filter(w => !want.has(w))
  // Result titles often lead with the author ("Andy Weir/Project Hail Mary");
  // leave those words out so they don't dilute the comparison.
  const got = new Set(tokens(result.title).filter(w => !extraBrand.includes(w)))
  if (!want.size || !got.size) return 0
  const hit = new Set([...want].filter(w => got.has(w)))
  const recall = sumWeights(hit) / sumWeights(want)
  const precision = sumWeights(hit) / sumWeights(got)
  let score = 0.7 * recall + 0.3 * precision
  if (extraBrand.length) {
    const resultWords = new Set(tokens([result.title, ...(result.tags || [])].join(' ')))
    const brandHits = extraBrand.filter(w => resultWords.has(w)).length
    score += 0.15 * (brandHits / extraBrand.length)
  }
  return Math.min(1, score)
}

// True when a result names the product's brand (for preferring an exact
// branded item over a generic swap)
function hasBrand(product, result) {
  const brand = brandTokens(product.brand)
  if (!brand.length) return false
  const words = new Set(tokens([result.title, ...(result.tags || [])].join(' ')))
  return brand.every(w => words.has(w))
}

export function searchUrl(q) {
  return `${SITE}/?q=${encodeURIComponent(q)}`
}

// Runs the whole match against a search function (q) => results[].
// Returns { kind: 'swap'|'item'|'none', strong, query, matches[], openUrl, label }
export async function findMatches(product, swapTypes, search) {
  const swap = detectSwap(product, swapTypes)
  // Branded swap items (Carhartt tee, Darn Tough socks): the same item from a
  // worker-owned store beats a generic swap when it exists.
  if (swap && product.brand) {
    const item = await findItem(product, search)
    if (item.strong && hasBrand(product, item.matches[0])) return item
  }
  if (swap) {
    for (const q of swapQueries(product, swap)) {
      const results = await search(q)
      if (results.length >= 3) {
        return {
          kind: 'swap', strong: true, query: q, label: swap.label,
          matches: results.slice(0, 5).map(r => ({ ...r, score: null })),
          openUrl: searchUrl(q),
        }
      }
    }
  }
  return findItem(product, search)
}

async function findItem(product, search) {
  let best = { score: 0 }
  let bestQuery = null
  let pool = new Map()
  for (const q of itemQueries(product)) {
    const results = await search(q)
    for (const r of results) {
      const score = scoreResult(product, r)
      if (!pool.has(r.url) || pool.get(r.url).score < score) pool.set(r.url, { ...r, score })
      if (score > best.score) { best = { ...r, score }; bestQuery = q }
    }
    if (best.score >= STRONG) break
  }

  const matches = [...pool.values()]
    .filter(r => r.score >= WEAK)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
  if (!matches.length) return { kind: 'none', strong: false, matches: [] }
  const strong = best.score >= STRONG
  return {
    kind: 'item', strong, query: bestQuery, matches,
    openUrl: strong ? best.url : searchUrl(bestQuery),
  }
}
