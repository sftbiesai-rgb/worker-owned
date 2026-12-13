import MiniSearch from 'minisearch'

// Normalize compound terms so multi-word concepts become single tokens.
// Applied to both product text (at index time) and queries (at search time).
// All compounds run as one combined regex: one pass instead of ~30 per string.
const COMPOUNDS = [
  [/t[-\s]shirts?\b/, 'tshirt'],
  [/long[-\s]sleev\w*/, 'longsleeve'],
  [/short[-\s]sleev\w*/, 'shortsleeve'],
  [/v[-\s]neck/, 'vneck'],
  [/crew[-\s]neck/, 'crewneck'],
  [/button[-\s]down/, 'buttondown'],
  [/button[-\s]up/, 'buttonup'],
  [/polo\s+shirt/, 'poloshirt'],
  [/dress\s+shirt/, 'dressshirt'],
  [/hot\s+sauce/, 'hotsauce'],
  [/nut\s+butter/, 'nutbutter'],
  [/peanut\s+butter/, 'peanutbutter'],
  [/olive\s+oil/, 'oliveoil'],
  [/ice\s+cream/, 'icecream'],
  [/maple\s+syrup/, 'maplesyrup'],
  [/board\s+games?\b/, 'boardgame'],
  [/card\s+games?\b/, 'cardgame'],
  [/video\s+games?\b/, 'videogame'],
  [/blu[-\s]?ray/, 'bluray'],
  [/fair\s+trade/, 'fairtrade'],
  [/sea\s+vegetables?/, 'seavegetable'],
  [/dark\s+roast/, 'darkroast'],
  [/medium\s+roast/, 'mediumroast'],
  [/light\s+roast/, 'lightroast'],
  [/cold\s+brew/, 'coldbrew'],
  [/rain\s+jacket/, 'rainjacket'],
  [/face\s+wash/, 'facewash'],
  [/body\s+wash/, 'bodywash'],
  [/hand\s+soap/, 'handsoap'],
  [/lip\s+balm/, 'lipbalm'],
  [/red\s+mill/, 'redmill'],
]
// Each compound is one capture group; the first group that matched picks the replacement
const COMPOUND_RE = new RegExp(COMPOUNDS.map(([re]) => `(${re.source})`).join('|'), 'g')

function normalizeText(text) {
  return text.toLowerCase()
    // Possessives: "men's" / "mens" / "kids'" all index and search the same
    .replace(/(\w)['\u2019]s\b/g, '$1s')
    .replace(/s['\u2019](?=\s|$)/g, 's')
    .replace(/\b(wo)?mens\b/g, '$1men')
    .replace(COMPOUND_RE, (...m) => COMPOUNDS[m.indexOf(m[0], 1) - 1][1])
}

// Light plural stemming so "boots" finds "Boot" and "pants" finds "Pant".
// Applied to every token at index and query time.
function stemTerm(term) {
  const t = term.toLowerCase()
  if (t.length <= 3) return t
  // berry/berries and hoodie/hoodies both meet at "-ie"
  if (t.endsWith('ies')) return t.slice(0, -1)
  if (/[^aeiou]y$/.test(t)) return t.slice(0, -1) + 'ie'
  if (/(ch|sh|x|zz|ss)es$/.test(t)) return t.slice(0, -2)
  if (/(ss|us|is)$/.test(t)) return t
  if (t.endsWith('s')) return t.slice(0, -1)
  return t
}

// Repeated words (stores often append the product type: "Ground Coffee Coffee")
// would otherwise inflate term frequency and push those items to the top.
function dedupeWords(text) {
  return [...new Set(text.split(/\s+/))].join(' ')
}

const INDEX_OPTIONS = {
  fields: ['title', 'tagsText'],
  processTerm: stemTerm,
  searchOptions: {
    boost: { title: 3, tagsText: 1 },
    // Stemming covers plurals; prefix only helps long partial words
    prefix: (term) => term.length > 5,
    fuzzy: (term) => term.length > 8 ? 0.15 : false,
    combineWith: 'AND',
  },
}

// Load an index serialized at build time (scripts/build-search-index.mjs)
export function loadProductIndex(json) {
  return MiniSearch.loadJSON(json, INDEX_OPTIONS)
}

export function buildProductIndex(products) {
  const ms = new MiniSearch(INDEX_OPTIONS)

  // ~200K products share ~34K distinct tags, so normalize each tag once
  const tagCache = new Map()
  const normTag = t => {
    let v = tagCache.get(t)
    if (v === undefined) { v = normalizeText(t); tagCache.set(t, v) }
    return v
  }
  ms.addAll(products.map((p, i) => ({
    id: i,
    title: dedupeWords(normalizeText(p.title || '')),
    tagsText: dedupeWords((p.tags || []).map(normTag).join(' ')),
  })))

  return ms
}

// The item a title describes is usually its last real word: "Wildflower Honey"
// is honey, "Honey Stinger Energy Gel" is a gel. Ignore trailing variant/size
// noise ("- Lavender", "(2 Pack)", "12 oz").
const SIZE_WORD = /^(\d.*|oz|fl|lb|lbs|ct|count|pk|pack|piece|pc|g|kg|ml|l|in|inch|ft|x|each|set|of|assorted|asst)$/
function headTerm(title) {
  const main = normalizeText(title).split(/\s[-|–—]\s|[(@,:]/)[0]
  // Bull Moose style "Artist/Title": use the part after the slash
  const part = main.includes('/') ? main.split('/').pop() : main
  const tokens = part.split(/[^a-z0-9]+/).filter(t => t && !SIZE_WORD.test(t))
  return tokens.length ? stemTerm(tokens[tokens.length - 1]) : ''
}

const WORKER_OWNED = /worker co-op|worker-owned|worker owned|worker collective/

export function searchProducts(query, products, index) {
  if (!query.trim() || !index) return []

  const normalized = normalizeText(query.trim())
  const words = normalized.split(/\s+/).filter(w => w.length > 1)
  if (words.length === 0) return []

  // Partial words ("choc") get prefix matching when they're rare as a whole word
  const partial = new Set(words.map(stemTerm).filter(t =>
    t.length >= 3 && index.search(t, { prefix: false, fuzzy: false }).length < 20))
  const results = index.search(words.join(' '), {
    prefix: (term) => term.length > 5 || partial.has(term),
  })

  const queryHeads = new Set(words.map(stemTerm))
  const items = results
    .filter(r => products[r.id]?.available !== false)
    .map(r => ({ r, p: products[r.id], head: queryHeads.has(headTerm(products[r.id].title || '')) }))

  // Category intent: the sections where the query word is the item itself
  // (not a brand or color). "honey" -> Food & Drink, not Mabel + Honey onesies.
  const headSections = new Map()
  let headTotal = 0
  for (const it of items) {
    if (!it.head) continue
    headTotal++
    headSections.set(it.p.site_section, (headSections.get(it.p.site_section) || 0) + 1)
  }
  const intent = new Set()
  if (headTotal >= 5) {
    for (const [sec, n] of headSections) if (n / headTotal >= 0.25) intent.add(sec)
  }

  const scored = items.map(({ r, p, head }) => {
    const ot = (p.ownership_type || '').toLowerCase()
    const coop = WORKER_OWNED.test(ot) ? 0.15 : ot.includes('co-op') ? 0.08 : 0
    const mult = 1 + (head ? 0.6 : 0) + (intent.has(p.site_section) ? 0.3 : 0) + coop
    return { p, effective: r.score * mult }
  })
  scored.sort((a, b) => b.effective - a.effective)

  // Listings the store's last scrape couldn't confirm go last
  const sure = scored.filter(s => !s.p.unsure), unsure = scored.filter(s => s.p.unsure)
  return [...diversifyStores(sure, intent), ...unsure].map(s => s.p)
}

// Store variety for the first pages: each item already placed from a store
// discounts that store's next item, so big catalogs (Equal Exchange, Scheels)
// can't fill page one. Only items scoring close to the best match, and in the
// query's category when it has one, get reshuffled; everything else keeps its
// rank, so variety never promotes weak matches ("Pablo Honey" for honey).
const DIVERSIFY_SLOTS = 120
const DIVERSIFY_FLOOR = 0.6
const STORE_DECAY = 0.85
function diversifyStores(scored, intent) {
  if (!scored.length) return scored
  const floor = scored[0].effective * DIVERSIFY_FLOOR
  let n = 0
  while (n < scored.length && scored[n].effective >= floor) n++
  const eligible = s => !intent.size || intent.has(s.p.site_section)
  const pool = scored.slice(0, n).filter(eligible)
  const out = []
  const placed = new Map()
  for (let i = 0; i < n && out.length < DIVERSIFY_SLOTS; i++) {
    if (!eligible(scored[i])) { out.push(scored[i]); continue }
    let best = 0, bestScore = -Infinity
    for (let j = 0; j < pool.length; j++) {
      const s = pool[j].effective * STORE_DECAY ** (placed.get(pool[j].p.store_name) || 0)
      if (s > bestScore) { bestScore = s; best = j }
    }
    const [pick] = pool.splice(best, 1)
    placed.set(pick.p.store_name, (placed.get(pick.p.store_name) || 0) + 1)
    out.push(pick)
  }
  const used = new Set(out)
  return out.concat(scored.filter(s => !used.has(s)))
}

// Company search — small dataset, no index needed
function wordMatch(text, stems) {
  if (!text) return false
  const lower = text.toLowerCase().replace(/['']/g, '')
  return stems.some(s => {
    const idx = lower.indexOf(s)
    if (idx === -1) return false
    if (idx > 0 && /[a-z]/.test(lower[idx - 1])) return false
    return true
  })
}

function stemWord(w) {
  const forms = new Set([w])
  if (w.endsWith('ies')) forms.add(w.slice(0, -3) + 'y')
  else if (w.endsWith('ses') || w.endsWith('xes') || w.endsWith('zes') || w.endsWith('shes') || w.endsWith('ches')) forms.add(w.slice(0, -2))
  else if (w.endsWith('s') && !w.endsWith('ss')) forms.add(w.slice(0, -1))
  if (w.endsWith('ing') && w.length > 4) {
    forms.add(w.slice(0, -3))
    forms.add(w.slice(0, -3) + 'e')
    if (w.length > 5 && w[w.length - 4] === w[w.length - 5]) forms.add(w.slice(0, -4))
  }
  if (w.endsWith('ed') && w.length > 3) {
    forms.add(w.slice(0, -2))
    forms.add(w.slice(0, -1))
    if (w.endsWith('ied')) forms.add(w.slice(0, -3) + 'y')
    if (w.length > 4 && w[w.length - 3] === w[w.length - 4]) forms.add(w.slice(0, -3))
  }
  if (w.endsWith('er') && w.length > 3) {
    forms.add(w.slice(0, -2))
    forms.add(w.slice(0, -1))
    if (w.length > 4 && w[w.length - 3] === w[w.length - 4]) forms.add(w.slice(0, -3))
  }
  return [...forms]
}

const SYNONYMS = {
  tee: ['tshirt', 'tee'], tshirt: ['tshirt', 'tee'],
  mug: ['cup', 'mug'], cup: ['mug', 'cup'],
  pants: ['trousers', 'jeans', 'pants'], trousers: ['pants', 'trousers'],
  sneakers: ['shoes', 'sneakers'], shoes: ['sneakers', 'footwear', 'shoes'],
  hoodie: ['sweatshirt', 'hoodie'], sweatshirt: ['hoodie', 'sweatshirt'],
  bag: ['tote', 'bag', 'pouch'], tote: ['bag', 'tote'],
  chocolate: ['cocoa', 'cacao', 'chocolate'], cocoa: ['chocolate', 'cocoa', 'cacao'],
  tea: ['chai', 'tea'], chai: ['tea', 'chai'],
  cap: ['hat', 'cap', 'beanie'], hat: ['cap', 'hat', 'beanie'],
  vinyl: ['record', 'lp', 'vinyl'], record: ['vinyl', 'lp', 'record'],
  poster: ['print', 'poster'], print: ['poster', 'print'],
  jam: ['preserve', 'jelly', 'jam'], jelly: ['jam', 'preserve', 'jelly'],
  hotsauce: ['hotsauce', 'salsa'], salsa: ['hotsauce', 'salsa'],
}

function urlWords(url) {
  if (!url) return ''
  try { return new URL(url).pathname.replace(/[^a-z0-9]+/gi, ' ').toLowerCase() }
  catch { return '' }
}

export function searchCompanies(inputValue, companies) {
  if (!inputValue.trim()) return []
  const words = inputValue.toLowerCase().trim().replace(/['']/g, '').split(/\s+/).filter(Boolean)
  const wordStems = words.map(w => {
    const stems = stemWord(w)
    const syns = SYNONYMS[w]
    if (syns) for (const s of syns) stems.push(...stemWord(s))
    return [...new Set(stems)]
  })
  const scored = []
  for (const c of companies) {
    let allMatch = true
    let score = 0
    const nameLower = (c.name || '').toLowerCase().replace(/['']/g, '')
    const notesLower = (c.notes || '').toLowerCase()
    const catLower = (c.category || '').toLowerCase()
    const slugText = urlWords(c.url)
    for (const stems of wordStems) {
      const inName = wordMatch(nameLower, stems)
      const inCat = wordMatch(catLower, stems)
      const inNotes = wordMatch(notesLower, stems)
      const inSlug = wordMatch(slugText, stems)
      if (!inName && !inCat && !inNotes && !inSlug) { allMatch = false; break }
      if (inName) score += 5
      else if (inCat) score += 2
      else if (inNotes) score += 1
      else if (inSlug) score += 1
    }
    if (allMatch) scored.push({ c, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.map(s => s.c)
}

// Expand compact search.json: [title, price, image, url, storeIdx, sectionIdx, tagIds, available?, formats?, priceFrom?]
// ID = array index; tags are numeric IDs into data.t; section is index into data.c
export function hydrateSearchData(data) {
  const stores = data.s
  const tagDict = data.t || []
  const sectionDict = data.c || []
  return data.p.map((p, i) => {
    const store = stores[p[4]]
    const tags = p[6] === 0 ? [] : (p[6] || []).map(id => tagDict[id])
    const product = {
      id: i, title: p[0], price: p[1] || null,
      image: p[2] ? (store.ip || '') + p[2] : null,
      url: (store.up || '') + p[3],
      store_name: store.n, store_url: store.u, ownership_type: store.o,
      site_section: sectionDict[p[5]],
      tags,
      available: p[7] !== 0,
    }
    if (p[7] === 2) product.unsure = true
    if (p[8]) product.formats = p[8]
    if (p[9]) product.priceFrom = true
    return product
  })
}
