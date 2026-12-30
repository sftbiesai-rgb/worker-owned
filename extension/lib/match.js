// Matching logic for the extension: turns a product seen on some store into
// workerowned.info search queries and scores the results. No Chrome APIs here,
// so scripts/test-extension-match.mjs can run it in Node.
//
// The site's search requires every query word to match, so queries start
// specific and get shorter until something comes back.

export const SITE = 'https://www.workerowned.info'

// The kinds of shop people can choose to search (popup "Search" row).
// shape: the badge character shown when this kind has a match.
// color: this kind's color in the popup.
// catMap: swap rows name workerowned sections; [this site's section, its URL slug]
export const SOURCES = {
  worker: { id: 'worker', label: 'Worker owned', adj: 'worker-owned', site: SITE, shape: '✓', color: '#1E8E3E' },
  purpose: {
    id: 'purpose', label: 'Purpose owned', adj: 'purpose-owned', site: 'https://purposeowned.vercel.app', shape: '▲', color: '#1A73E8',
    catMap: { 'Home Goods & Services': ['Home Goods', 'home-goods'], 'Food & Drink': ['Food & Pantry', 'food-pantry'] },
  },
  // Placeholder: selectable, finds nothing yet
  local: { id: 'local', label: 'Local', adj: 'local', site: null, shape: '■', color: '#8E24AA', soon: true },
}
export const SOURCE_IDS = ['worker', 'purpose', 'local']
export const DEFAULT_SOURCES = { worker: true, purpose: false, local: false }

// How close a kind's match is. The icon and the popup both go by this, so
// they always show the same shape and color.
export function levelOf(m) {
  if (!m?.matches?.length) return null
  return !m.strong ? 'loose' : m.kind === 'item' ? 'same' : 'similar'
}
export const LEVELS = ['same', 'similar', 'loose'] // best first
// Loose matches get a smaller shape
export const SMALL_SHAPE = { worker: '•', purpose: '▴', local: '▪' }
export const LEVEL_COLOR = { same: '#1E8E3E', similar: '#E8710A', loose: '#C77700' }

// The chosen kinds, in order; worker owned if nothing valid is saved
export function chosenSources(saved) {
  const ids = SOURCE_IDS.filter(id => saved && saved[id])
  return ids.length ? ids : ['worker']
}

// A swap row's section on a source's site: [section to filter on, URL slug]
function swapCat(swap, source) {
  if (!swap.cat) return null
  if (source.catMap) return source.catMap[swap.cat] || null
  return [swap.cat, swap.cat]
}

// Score thresholds (0-1), tuned with scripts/test-extension-match.mjs
export const STRONG = 0.6 // badge lights up
export const GREEN = 0.68 // green, opens the item (lower: orange, a near match)
export const WEAK = 0.45 // shown in the popup as alternatives

// Words that say nothing about what the item is
const STOP = new Set(`a an and the of for with in on to by from at or is
  new pack set count ct oz fl lb lbs g kg ml l inch in ft cm mm size sizes
  pcs piece pieces each per bundle value premium quality best great perfect gift ideal
  amazon exclusive basics edition official authentic genuine
  novel paperback hardcover hardback kindle audiobook book books`.split(/\s+/).filter(Boolean))

// Words that describe a variant (color, size, who it's for). They count a
// little when comparing titles but stay out of search queries, since the
// site's search requires every query word to match.
const DESCRIPTOR = new Set(`men mens women womens unisex adult adults kid kids boy boys girl girls
  youth toddler baby black white gray grey red blue green navy brown beige pink purple yellow
  orange small medium large xl xxl xs`.split(/\s+/).filter(Boolean))

// Media formats: a Blu-ray shouldn't match its soundtrack or a toy
const FORMATS = [
  ['video', /\b(blu ?ray|dvd|4k uhd|uhd)\b/],
  ['game', /\b(playstation|ps[345]|xbox|nintendo switch|switch 2|wii u?|3ds|gamecube)\b/],
  ['audio', /\b(vinyl|\d?lp|\d?cd|cassette|soundtrack|o s t)\b/],
  ['tabletop', /\b(board game|card game|tabletop)\b/],
]
const FORMAT_WORD = /^(vinyl|\d?lp|\d?cd|cassette)$/
// Formats whose "brand" is a publisher or studio that store titles leave out
const PUBLISHED = new Set(['game', 'video', 'tabletop'])
function formatOf(text) {
  const t = ' ' + normalize(text) + ' '
  for (const [name, re] of FORMATS) if (re.test(t)) return name
  return null
}

export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]s\b/g, '')
    .replace(/([a-z])\+(?=\s|$)/g, '$1 plus') // "Wave+"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 3 && w.endsWith('es') && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

// Sizes and quantities ("28 oz", "12-Pair Pack", "10,000mAh") say nothing about the item
const UNIT = /\b\d+([.,]\d+)?\s*(oz|ounces?|fl|lbs?|pounds?|g|grams?|kg|ml|l|liters?|ct|count|pk|packs?|pairs?|in|inch(es)?|ft|feet|cm|mm|qt|quarts?|gallons?|mah|w|watts?|v|volts?|gb|tb|pieces?|pcs?|x|cup|percent|tubes?|bars?|rolls?|sheets?|colors?|blocks?|cards?|players?|sachets?|capsules?|pods?|bags?|cans?|bottles?|softgels?|caplets?|tablets?|lumens?|qts?|hours?)\b/g
// Model numbers and sequels ("990", "Pegasus 40", "Red Dead Redemption 2") do matter
const NUMBER = /^\d{1,4}$/

export function tokens(s, { forQuery = false } = {}) {
  return normalize(normalize(s).replace(UNIT, ' ')).split(' ')
    .filter(w => w && !STOP.has(w) && (NUMBER.test(w) || w.length > 1) && !/^\d{5,}$/.test(w))
    .filter(w => !forQuery || (!DESCRIPTOR.has(w) && !NUMBER.test(w)))
    .map(stem)
}

// The part of a store title that names the item: drop parentheticals and the
// list of features most retailers tack on after a comma, dash or pipe.
export function cleanTitle(title, brand) {
  let t = String(title || '')
  // "The Lodge by Natasha Preston (Paperback)": the author isn't the title
  const by = t.toLowerCase().lastIndexOf(' by ' + String(brand || '~').toLowerCase())
  if (by > 0 && BOOK_FORMAT.test(t)) t = t.slice(0, by)
  // "Catan - The Game Strategy Board Game for Ages 10 and up, from Asmodee"
  if (formatOf(t) === 'tabletop') t = t.replace(/,?\s+from asmodee\b.*$/i, '').replace(/\s+for (ages )?\d+.*$/i, '').replace(/\s+[-–—]\s+the game\b/i, '')
  t = t
    // Walmart adds this to every record
    .replace(/\s+-\s+music & performance\b/i, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    // Marketplace listing noise (eBay): "Brand New/Sealed", "Factory Sealed",
    // "Free Shipping", "1 LP" -> "LP"
    .replace(/\b(brand new|factory sealed|new\s*\/\s*sealed|still sealed|sealed|free shipping|fast shipping|ships free|nm\/nm|vg\+?)\b/gi, ' ')
    .replace(/\bNEW\b/g, ' ') // shouted "NEW" only; "New Order" stays
    .replace(/\b\d+\s*(lp|cd|dvd)\b/gi, '$1')
    .replace(/\s+[-–—|,]\s*(?=[-–—|,]|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Keep the first segment if it's descriptive enough on its own, skipping a
  // leading segment that's just the brand or artist ("Taylor Swift - Lover")
  const b = new Set(brandTokens(brand))
  // Books drop the subtitle after a colon; games and movies keep it, since
  // "Zelda: Tears of the Kingdom" isn't any Zelda
  const media = formatOf(title) === 'game' || formatOf(title) === 'video'
  const segs = t.split(media ? /\s+[|–—-]\s+|,\s+/ : /\s+[|–—-]\s+|,\s+|:\s+/)
  const i = segs.findIndex(s => { const ws = tokens(s); return ws.length && !ws.every(w => b.has(w)) })
  const seg = segs[i]
  // "Taylor Swift - Folklore - Vinyl": a short first part followed by another
  // is usually artist + title, so keep both
  // ("CATAN Board Game - Embark on a Journey" is a name and a slogan)
  if (seg && i === 0 && segs.length > 1 && tokens(seg).length <= 3 && /\s[-–—|]\s/.test(t) && formatOf(seg) !== 'tabletop') t = seg + ' ' + segs[1]
  else if (seg && tokens(seg).length >= 2) t = seg
  return t
}

// How stores mark a book ("Hardcover" alone can be a notebook)
const BOOK_FORMAT = /\((mass market )?(paperback|hardcover|hardback|board book)\)|,\s*(paperback|hardcover|hardback)\s*$/i
const isBook = (product) => (BOOK_FORMAT.test(product.title) || /^books$/i.test((product.categories || [])[0] || '')) && !/\b(notebook|journal|planner|sketchbook)\b/i.test(product.title)

const RECORD_LABEL = /\b(records|recordings|music group|entertainment)\b/i

// The brand as the product title names it: "Darn Tough Vermont" and
// "Catan Studio" are "Darn Tough" and "Catan" when titles start that way,
// so searches and the brand check don't hunt for "vermont" or "studio"
function productBrand(product) {
  const b = brandTokens(product.brand)
  const t = tokens(product.title)
  let k = 0
  while (k < b.length && t[k] === b[k]) k++
  return k > 0 && k < b.length ? b.slice(0, k) : b
}

function brandTokens(brand) {
  // A record label isn't the artist ("XL Recordings" on an eBay LP)
  if (RECORD_LABEL.test(brand || '')) return []
  const b = normalize(brand)
    .replace(/^(visit the|brand|by)\s+/, '')
    .replace(/\s+store$/, '')
  return tokens(b)
}

// --- "Same kind of thing" swaps (coffee, socks...) ---

export function detectSwap(product, swapTypes = []) {
  const title = normalize(product.title)
  const hay = normalize([product.title, ...(product.categories || [])].join(' '))
  for (const row of swapTypes) {
    const match = new RegExp(row.match, 'i')
    if (!match.test(hay)) continue
    // Only the shop's category says so ("Tops + Tees"), and the title names
    // something else (a hoodie)
    if (row.other && !match.test(title) && new RegExp(row.other, 'i').test(title)) continue
    if (row.exclude && new RegExp(row.exclude, 'i').test(normalize(product.title))) continue
    return row
  }
  return null
}

// A child's shirt or socks: only children's ones will do
const forKids = (product, row) => (row.keep || []).includes('kids') && kidsOnly(product.title)

// Most specific first: all kept attributes + type, then fewer, then type alone
export function swapQueries(product, row) {
  const title = ' ' + normalize(product.title) + ' '
  const attrs = []
  for (const k of row.keep || []) {
    const n = normalize(k)
    if (!title.includes(' ' + n + ' ')) continue
    // "bar soap" already covers "soap"
    if (attrs.some(a => (' ' + normalize(a) + ' ').includes(' ' + n + ' '))) continue
    attrs.push(k)
  }
  const base = row.query || ''
  const qs = []
  const add = (q) => { q = q.trim().replace(/\s+/g, ' '); if (q && !qs.includes(q)) qs.push(q) }
  if (forKids(product, row)) add('kids ' + base)
  for (let n = Math.min(attrs.length, 3); n >= 1; n--) add([...attrs.slice(0, n), base].join(' '))
  // "stout" on its own, when breweries name the style but not "beer"
  if (row.alone) for (const a of attrs) add(a)
  add(base)
  if (!base && attrs.length) add(attrs[0])
  for (const q of row.fallback || []) add(q)
  return qs
}

// Swap results that are really that kind of thing: in the row's section,
// matching `only` and not `drop` (root beer isn't beer)
function swapKeeps(row, cat) {
  const only = row.only && new RegExp(row.only, 'i')
  const drop = row.drop && new RegExp(row.drop, 'i')
  return (r) => {
    if (cat && r.site_section !== cat[0]) return false
    const t = normalize(r.title)
    return (!only || only.test(t)) && (!drop || !drop.test(t))
  }
}

// Results from shops the extension never shows (category map blockStores)
export function withoutBlocked(results, blockStores = []) {
  if (!blockStores.length) return results
  const blocked = new Set(blockStores)
  return results.filter(r => !blocked.has(r.store_name))
}

// --- "Same item" matching ---

export function itemQueries(product) {
  const core = tokens(cleanTitle(product.title, product.brand), { forQuery: true })
  const brand = productBrand(product)
  // Drop the brand only where it leads the title ("Best Brushes Dish Brush"
  // keeps its "brush")
  let rest = core
  let i = 0
  while (i < rest.length && brand.includes(rest[i])) i++
  rest = rest.slice(i)
  if (!rest.length) rest = core.filter(w => !brand.includes(w))
  const qs = []
  const add = (ws) => { const q = ws.join(' ').trim(); if (q && !qs.includes(q)) qs.push(q) }
  // Most specific first. The site's search needs every word to match, so
  // shorter queries follow: the start of the name, then its end, where the
  // noun naming the item usually is ("unbleached all purpose flour" -> "purpose flour")
  if (brand.length) add([...brand, ...rest.slice(0, 4)])
  add(rest.slice(0, 5))
  add(rest.slice(0, 3))
  if (brand.length) add([...brand, ...rest.slice(0, 2)])
  if (rest.length > 3) add(rest.slice(-3))
  if (rest.length > 2) add(rest.slice(-2))
  // "CATAN Board Game": the name is the brand, and "board game" alone finds
  // every board game
  if (brand.length && PUBLISHED.has(formatOf(product.title)) && rest.every(w => GENERIC.has(w))) qs.splice(1, 0, brand.join(' '))
  // Adele's "21": the album's name is a number, which searches usually skip
  if (formatOf(product.title) === 'audio' && brand.length && !rest.some(w => !FORMAT_WORD.test(w) && !GENERIC.has(w) && !brand.includes(w))) {
    const nums = tokens(cleanTitle(product.title, product.brand)).filter(w => NUMBER.test(w))
    if (nums.length) qs.unshift([...brand, nums[0]].join(' '))
  }
  // Brand and model alone ("jetboil flash"), when stores word the rest differently
  const model = rest.find(w => !GENERIC.has(w))
  const out = [...new Set(qs)].slice(0, 6)
  if (brand.length && model && !out.includes([...brand, model].join(' '))) out.push([...brand, model].join(' '))
  // "sony mdr 7506", for shops that write MDR7506 as MDR-7506
  const code = rest.map(w => w.match(/^([a-z]{2,})(\d{3,}[a-z]*)$/)).find(Boolean)
  if (code) out.splice(1, 0, [...brand, code[1], code[2]].join(' '))
  // Brand, thing and size ("lodge skillet 10.25"), for things sold in many sizes
  const inches = sizesOf(product.title).find(([, u]) => u === 'i')
  const thing = headWord(cleanTitle(product.title, product.brand), new Set(core), null)
  if (brand.length && inches && thing && !brand.includes(thing)) out.splice(1, 0, [...brand, thing, inches[0]].join(' '))
  // Brand and thing ("hydro flask bottle"), when shops leave out a word
  // between them ("hydro flask water bottle")
  const short = [...brand, thing].join(' ')
  if (brand.length && thing && !brand.includes(thing) && !PUBLISHED.has(formatOf(product.title)) && !out.includes(short)) out.push(short)
  return out
}

// Words that name a kind of thing rather than the thing itself. Sharing them
// ("board game", "running shoe") says little, so they count for less.
const GENERIC = new Set(`game board card puzzle toy shoe sneaker boot sandal shirt tshirt tee
  jacket coat pant jean short sock hat cap glove bag backpack bottle cup mug tumbler
  kit tool set case cover box bar original classic scent edition deluxe collection
  series volume vol part record album soundtrack movie film season complete player
  running hiking walking training indoor outdoor sleeve long fit regular pocket
  crew fleece sweater hoodie dress top cotton wool organic natural`.split(/\s+/).filter(Boolean).map(stem))
const WORN = new Set('shoe sneaker boot sandal jacket'.split(' '))
const weight = (w) => (GENERIC.has(w) || DESCRIPTOR.has(w) ? 0.3 : 1)
const sumWeights = (ws) => [...ws].reduce((s, w) => s + weight(w), 0)

// How well a search result matches the product: weighted share of the
// product's title words found in the result title (and vice versa), plus a
// bonus when the brand (or a book's author) shows up in the result.
export function scoreResult(product, result) {
  const score = scoreAs(product, result)
  // A brand's own shop leaves its name off its listings: compare without it
  // too, when that still leaves a name to compare
  if (!ownShop(product, result)) return score
  const its = new Set([...brandTokens(product.brand), ...tokens(result.store_name)])
  const rest = new Set(tokens(cleanTitle(product.title, product.brand)).filter(w => !its.has(w)))
  if (sumWeights(rest) < 1) return score
  const got = new Set(tokens(result.title))
  const shared = sumWeights([...rest].filter(w => got.has(w))) / sumWeights(rest)
  return shared < 0.6 ? score : Math.max(score, 0.9 * scoreAs(product, result, its))
}
function scoreAs(product, result, unbranded = null) {
  const want = new Set(tokens(cleanTitle(product.title, product.brand)))
  // Brand words not already in the title, e.g. the author of a book
  const extraBrand = productBrand(product).filter(w => !want.has(w))
  if (unbranded) for (const w of [...want]) if (unbranded.has(w)) want.delete(w)
  // Result titles often lead with the author ("Andy Weir/Project Hail Mary");
  // leave those words out so they don't dilute the comparison.
  const got = new Set(tokens(result.title).filter(w => !extraBrand.includes(w)))
  // A name like "Disc-O-Bed" or "Kid-O-Bunk" in the result isn't the words
  // "bed" or "bunk" (unless the product has the same name: Therm-a-Rest)
  const pNorm = ' ' + normalize(product.title) + ' '
  const nameOnly = new Set()
  for (const m of String(result.title).matchAll(/\b([a-z]+)-([a-z])-([a-z]+)\b/gi)) {
    if (!pNorm.includes(' ' + normalize(m[0]) + ' ')) for (const w of tokens(m[0])) nameOnly.add(w)
  }
  if (!want.size || !got.size) return 0
  const hit = new Set([...want].filter(w => got.has(w) && !nameOnly.has(w)))
  const recall = sumWeights(hit) / sumWeights(want)
  // Format words in a listing ("Bends (Lp)") don't make it a worse match;
  // ties then go to the closest full title, so an LP page gets the LP
  const audio = formatOf(product.title) === 'audio'
  const counted = [...got].filter(w => want.has(w) || !audio || !FORMAT_WORD.test(w))
  const precision = sumWeights(hit) / (sumWeights(new Set(counted)) || 1)
  let score = 0.7 * recall + 0.3 * precision
  const bare = result.site_section === 'Books' && normalize(result.title) === normalize(product.title)
  if (extraBrand.length) {
    const resultWords = new Set(tokens([result.title, ...(result.tags || [])].join(' ')))
    const brandHits = extraBrand.filter(w => resultWords.has(w)).length
    score += 0.15 * (brandHits / extraBrand.length)
    // Short titles ("Becoming", "Blonde", "Kind of Blue") match all kinds of
    // things; without the author or artist they can't be a strong match.
    // (Games and movies list the publisher or studio, which stores leave out)
    const pfmt = formatOf(product.title)
    // A shop that lists just "Dune", with no author, is probably that book:
    // a near match
    if (!brandHits && sumWeights(want) <= 3 && !PUBLISHED.has(pfmt)) score = Math.min(score, bare ? STRONG + 0.02 : STRONG - 0.05)
  }
  // The page doesn't say whose it is, and shops have several things by that
  // name ("Rumours" by Anna Tite): a one-word title is only a maybe, two
  // words a near match
  if ((!product.brand || product.guessed) && ['Books', 'Music', 'Movies', 'Movies & TV'].includes(result.site_section) && result.title.includes('/') && sumWeights(want) <= 2) {
    const by = tokens(result.title.split('/')[0]), said = new Set(tokens(product.title))
    if (!by.some(w => said.has(w))) score = Math.min(score, sumWeights(want) <= 1.3 ? STRONG - 0.05 : STRONG + 0.05)
  }
  // Short titles need a tight match on the result's main part: "Dune" isn't
  // "Children of Dune"
  if (sumWeights(want) <= 3) {
    const main = new Set(tokens(mainPart(result.title, want, formatOf(product.title))).filter(w => !extraBrand.includes(w)))
    const said = new Set(tokens(product.title))
    const mainHit = [...main].filter(w => want.has(w) || said.has(w))
    if (main.size && sumWeights(mainHit) / sumWeights(main) < 0.6) score = Math.min(score, STRONG - 0.05)
  }
  // One-word movie titles ("Barbie") are too loose: the whole result title
  // has to be about that word, not "Barbie Of Swan Lake"
  if (formatOf(product.title) === 'video' && sumWeights(want) <= 1.3) {
    const all = new Set(tokens(String(result.title).split('@')[0]).filter(w => !extraBrand.includes(w)))
    if (sumWeights([...all].filter(w => want.has(w))) / sumWeights(all) < 0.6) score = Math.min(score, STRONG - 0.05)
  }
  // Variants and spin-offs of the thing aren't the thing ("Azul Mini",
  // "Arkham Horror ... Expansion", "Cards Against Humanity/Fantasy Pack")
  const fullTitle = new Set(tokens(result.title))
  const productAll = new Set(tokens(product.title))
  if ([...VARIANT].some(w => fullTitle.has(w) && !productAll.has(w))) score = Math.min(score, STRONG - 0.05)
  // Different active ingredient or sleeve length: not the same thing
  // (Advil isn't acetaminophen; a short-sleeve tee isn't a long-sleeve one)
  const pAll = ' ' + normalize(product.title) + ' ', rAll = ' ' + normalize(result.title) + ' '
  for (const [re, cap] of CONFLICTS) {
    const a = pAll.match(re), b = rAll.match(re)
    if (a && b && a[1] !== b[1]) score = Math.min(score, cap)
  }
  // The cover, cable or bucket for it isn't the thing itself
  if (!MEDIA.has(result.site_section) && ADD_ON.test(rAll) && !ADD_ON.test(pAll)) score = Math.min(score, WEAK - 0.05)
  // A cap or lid isn't the bottle it goes on
  if (/ (caps?|lids?|straws?) /.test(rAll) && !DRINKWARE.test(result.title.replace(/hydro flask/i, '')) && DRINKWARE.test(product.title.replace(/hydro flask/i, ''))) score = Math.min(score, WEAK - 0.05)
  // Mac & cheese isn't cheddar (but Fleetwood Mac is still Fleetwood Mac)
  if (rAll.includes(' mac cheese ') && !pAll.includes(' mac cheese ')) score = Math.min(score, STRONG - 0.05)
  // Body care in the result but not the product: almond butter isn't almond body butter
  if ([...BODY_CARE].some(w => fullTitle.has(w) && !productAll.has(w))) score = Math.min(score, WEAK - 0.05)
  // A quoted design name ("'Kindness Is' Pride Post-It Notes", "\"El Agua Es
  // Vida\" Beanie") is a particular print, not the plain item
  const quoted = String(result.title).match(/(?:^|\s)['"“‘]([^'"”’]{3,})['"”’]/)
  if (quoted && tokens(quoted[1]).some(w => !productAll.has(w))) score = Math.min(score, STRONG - 0.05)
  // The result has to be the same kind of thing: its main noun must be in
  // the product title. Catches the dumbbell stand for dumbbells, the paddle
  // bag for a paddle, the jam ornament for jam.
  // A different main noun also keeps it out of the popup (Orange Cream soda
  // isn't Deodorant Cream)
  const head = headWord(result.title, want, formatOf(product.title))
  // ...unless both give the same set number (LEGO 10311), or the product's
  // title never says what it is ("Hoka Mens Clifton 9") and the brand is right
  const unsaid = WORN.has(head) && !hasWord(itemWords(product, want), head) && ![...productAll].some(w => GENERIC.has(w)) && hasBrand(product, result)
  if (unsaid) score = Math.min(score, STRONG + 0.02)
  // ("JBL - Endurance Peak 4 - True Wireless Earbuds": what it is comes late)
  const later = productAll.has(head) && /\s-\s.*\s-\s/.test(product.title) && hasBrand(product, result)
  if (head && !sameCode(product, result) && !unsaid && !later && !hasWord(itemWords(product, want), head)) score = Math.min(score * 0.6, STRONG - 0.05)
  // Different media format (the movie vs. its soundtrack or a toy)
  const pf = formatOf(product.title)
  const rf = formatOf([result.title, ...(result.tags || [])].join(' '))
  if (pf && rf && pf !== rf) score *= 0.5
  else if ((pf === 'video' || pf === 'game') && !rf) score = Math.min(score * 0.7, STRONG - 0.05)
  // A different number on a game, movie or album is a different work
  // ("Red Dead Redemption 2" vs the first one)
  if (pf && missingNumbers(product, result)) score = Math.min(score, STRONG - 0.05)
  // A different release of the same title ("Rumours Live", a tribute, karaoke)
  const variant = OTHER_RELEASE.exec(' ' + normalize(result.title) + ' ')
  if (variant && !(' ' + normalize(product.title) + ' ').includes(variant[0])) score = Math.min(score, STRONG - 0.05)
  // The Spanish edition of an English book isn't the same item, or a useful
  // suggestion: keep it out of the popup too
  if (isTranslation(product, result)) score = Math.min(score, WEAK - 0.05)
  // Made for someone else: the toddler jacket isn't the men's jacket (kept to
  // the popup); men's and women's versions count, but the right one goes first
  const who = differentWho(product, result)
  if (who === 'age') score = Math.min(score, STRONG - 0.05)
  else if (who) score -= 0.04
  // The page doesn't say who it's for: probably not only for kids
  else if (result.site_section === 'Apparel' && kidsOnly(result.title) && !CHILD.test(whoText([product.title, ...(product.categories || [])].join(' ')))) score = Math.min(score - 0.04, STRONG - 0.05)
  // Another model from the brand, or another book in the series
  const other = otherModel(product, result)
  if (other) score = Math.min(score, STRONG + (other === 'first' ? 0.02 : 0.05))
  if (otherBook(product, result)) score = Math.min(score, STRONG - 0.05)
  // Another size, or the large print edition: near at best, after the right one
  if (otherSize(product, result) || largePrint(product, result)) score = Math.min(score, STRONG + 0.05)
  if (otherWeight(product, result)) score = Math.min(score, STRONG + 0.05)
  if (otherTier(product, result)) score = Math.min(score, GREEN - 0.005)
  // AirPods Pro aren't a shoe in "Tart Apple"
  if (result.site_section === 'Apparel' && /\b(airpods?|iphone|ipad|macbook|earbuds?|headphones?)\b/i.test(product.title) && !/\b(airpods?|iphone|ipad|macbook|earbuds?|headphones?)\b/i.test(result.title)) score = Math.min(score, WEAK - 0.05)
  // A board game isn't the record or movie of that name ("Ticket To Ride")
  if (pf === 'tabletop' && MEDIA.has(result.site_section) && rf !== 'tabletop') score = Math.min(score, WEAK - 0.05)
  // A book isn't a kit, a poster or the soundtrack
  if (isBook(product) && (result.site_section !== 'Books' || rf)) score = Math.min(score, WEAK - 0.05)
  // The platform isn't the game's name: "Paw Patrol World" for Switch isn't
  // "Yoshi's Crafted World" for Switch
  if (pf === 'game' && rf === 'game') {
    const name = [...want].filter(w => !PLATFORM.has(w))
    if (name.length && sumWeights(name.filter(w => got.has(w))) / sumWeights(name) < 0.6) score = Math.min(score, WEAK - 0.05)
  }
  // Another album by the same artist
  if (audio && result.title.includes('/')) {
    const artist = new Set(tokens(result.title.split('/')[0]))
    const album = [...want].filter(w => !artist.has(w) && !FORMAT_WORD.test(w) && !extraBrand.includes(w))
    if (album.length && sumWeights(album.filter(w => got.has(w))) / sumWeights(album) < 0.5) score = Math.min(score, STRONG - 0.05)
  }
  // A pan that comes with a lid isn't the lid
  if (/\blids?\b/i.test(result.title.split(/\s+with\s+/i)[0]) && !/\blids?\b/i.test(product.title.split(/\s+with\s+/i)[0])) score = Math.min(score, WEAK - 0.05)
  // Regular before decaf, and the other way around
  if (DECAF.test(pAll) !== DECAF.test(rAll)) score -= 0.04
  // An album or a movie isn't food or a tool with the same words in its name
  if ((DISC.test(product.title) || RECORD_PAGE.test(product.title)) && !DISC_SHELF.has(result.site_section)) score = Math.min(score, WEAK - 0.05)
  // A book or record that shares only some of the words, by someone the page
  // doesn't mention: "The Mirror & the Light" for a mirror with lights
  // ("tabletop" can be a mirror's)
  if (MEDIA.has(result.site_section) && (!pf || pf === 'tabletop') && recall < 0.75 && !hasBrand(product, result)) score = Math.min(score, WEAK - 0.05)
  // Something sold by the ounce isn't a record or a book ("Bon Appetit
  // Danish, 3 oz" and the album "Bon Appetit!")
  if (MEDIA.has(result.site_section) && !pf && / \d+ ?(oz|ounces?|fl oz|lbs?|ml) /.test(pAll)) score = Math.min(score, WEAK - 0.05)
  // A listing that has only the product's flavor in common ("Protein Bars -
  // Cookies & Cream" and the ice cream "Cookies & Cream")
  const parts = product.title.split(/\s+-\s+/).map(normalize)
  if (!MEDIA.has(result.site_section) && parts.indexOf(normalize(result.title)) > 0 && !hasBrand(product, result)) score = Math.min(score, WEAK - 0.05)
  // One meaningful word in common and a different brand is a coincidence:
  // OLIPOP "Orange Cream" soda and a deodorant cream
  if (extraBrand.length && sumWeights(want) <= 1.3 && !PUBLISHED.has(pf) && !bare && !hasBrand(product, result)) score = Math.min(score, WEAK - 0.05)
  return Math.min(1, score)
}

// Midweight socks aren't the light ones: the weights each title names, when
// they have none in common
const weightsOf = (s) => {
  const t = ' ' + normalize(s).replace(/\b(ultra ?light|light|mid|heavy) ?weight\b/g, '$1') + ' '
  return ['ultralight', 'light', 'mid', 'heavy'].filter(w => t.includes(' ' + w + ' '))
}
function otherWeight(product, result) {
  if (result.site_section !== 'Apparel' && !/^Sporting Goods/.test(result.site_section)) return false
  // Nor are the insulated overalls the plain ones
  if (/\b(bibs?|overalls?|pants)\b/i.test(product.title) && /\binsulated\b/i.test(product.title) !== /\binsulated\b/i.test(result.title)) return true
  const a = weightsOf(product.title), b = weightsOf(result.title)
  return a.length > 0 && b.length > 0 && !a.some(w => b.includes(w))
}

// Splendor: Marvel isn't Splendor, and Catan's Seafarers expansion isn't
// Catan: a word of a board game's name that the listing leaves out
function otherGame(product, result) {
  if (formatOf(product.title) !== 'tabletop') return false
  const name = product.title.replace(/\([^)]*\)/g, ' ').split(/\b(?:(?:classic|original|family|strategy|kids|preschool|word|fun)\s+)*(?:board |card )?games?\b/i).find(x => tokens(x).length) || ''
  const got = new Set(tokens([result.title, result.store_name].join(' '))), brand = new Set(brandTokens(product.brand))
  return tokens(name).some(w => !brand.has(w) && !DESCRIPTOR.has(w) && !NUMBER.test(w) && !NAME_EXTRA.has(w) && !hasWord(got, w))
}
const NAME_EXTRA = new Set(tokens('refresh mystery electronic classic original family strategy player game board card'))

// The Actik Core isn't the Actik, the EKG isn't the EKG Pro, and a bare tool
// isn't the kit with batteries
const TIERS = ['core', 'pro', 'plus', 'max', 'ultra', 'lite', 'elite']
function otherTier(product, result) {
  if (!GEAR.has(result.site_section)) return false
  // ("20V MAX" is a voltage, "Pro-V" an ingredient)
  const text = (s) => ' ' + normalize(String(s || '').replace(/\d+\s*v(olts?)?\s*max\b/gi, ' ').replace(/\bpro-/gi, ' ')) + ' '
  const a = text(product.title + ' ' + (product.brand || '')), b = text(result.title), c = text(cleanTitle(product.title, product.brand))
  if (TIERS.some(w => c.includes(' ' + w + ' ') ? !b.includes(' ' + w + ' ') : b.includes(' ' + w + ' ') && !a.includes(' ' + w + ' '))) return true
  // The straw version, when the page doesn't mention a straw
  if (/ straw /.test(b) && !/ straws? /.test(a)) return true
  // Decaf isn't regular either
  return [/ (tool only|bare tool) /, DECAF].some(re => re.test(a) !== re.test(b))
}
const DECAF = / (decaf|decaffeinated) /
const PLATFORM = new Set(tokens('nintendo switch playstation ps3 ps4 ps5 xbox series one wii game physical 2 3 4 5 x s'))
const GEAR = new Set(['Sporting Goods', 'Sporting Goods & Outdoors', 'Home Goods', 'Home Goods & Services', 'Food & Pantry', 'Food & Drink', 'Electronics', 'Other'])
const DISC = /[([][^)\]]*\b(blu-?ray|dvd|cd|vinyl|lp|4k)\b[^)\]]*[)\]]/i
// "Michael Jackson - Off The Wall - Vinyl"
const RECORD_PAGE = /\s-\s.*\b(vinyl|lps?|cd)\b/i
const DISC_SHELF = new Set(['Books', 'Music', 'Movies', 'Movies & TV', 'Games'])

// Is this the brand's own shop ("Patagonia", "King Arthur Baking Company")?
function ownShop(product, result) {
  const brand = productBrand(product).filter(w => !NUMBER.test(w))
  const shop = new Set(tokens(result.store_name || ''))
  return brand.length > 0 && brand.join('').length > 3 && brand.every(w => shop.has(w))
}

// Listings nobody shopping for the product wants: gift cards, samples, lab gear
const NOT_IT = /\b(gift ?(cards?|certificates?)|samples?|swatch(es)?|water quality)\b|^free\b/i
const sellable = (product) => (r) => !NOT_IT.test(r.title) || DISC_SHELF.has(r.site_section) || NOT_IT.test(product.title)

// The same set or model number in both titles ("LEGO ... 10311")
function sameCode(product, result) {
  const codes = (s) => normalize(s).split(' ').filter(w => /^\d{5,6}$/.test(w))
  const theirs = new Set(codes(result.title))
  return codes(product.title).some(c => theirs.has(c))
}

const largePrint = (product, result) => / large print /.test(' ' + normalize(result.title) + ' ') && !/ large print /.test(' ' + normalize(product.title) + ' ')

// Who a title says it's for
const CHILD = / (kids?|child|childrens?|youth|boys?|girls?|toddlers?|baby|babies|infants?|newborns?) /
const ADULT = / (mens?|womens?|adults?|ladies) /
const MEN = / (mens?) /, WOMEN = / (womens?|ladies) /
const whoText = (s) => ' ' + String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' '
const kidsOnly = (s) => CHILD.test(whoText(s)) && !ADULT.test(whoText(s))
// Who the product is for: its title, or when that doesn't say, the page
// ("Ultra Mini Classic Boot" under Women > Shoes)
function audience(product) {
  const title = whoText(product.title)
  if (CHILD.test(title) || ADULT.test(title)) return title
  const page = whoText([product.who, ...(product.categories || [])].join(' '))
  const says = [MEN, WOMEN, CHILD].filter(re => re.test(page))
  return says.length === 1 ? title + page.match(says[0])[1] + ' ' : title
}
// Only things that come in sizes for people: a "Family Game for Kids" is the
// same game with or without those words
function differentWho(product, result) {
  if (['Books', 'Music', 'Movies', 'Games', 'Movies & TV', 'Toys & Games'].includes(result.site_section)) return null
  const p = audience(product), r = whoText(result.title)
  const pc = CHILD.test(p), rc = CHILD.test(r)
  // "Unisex Kids and Adults" is for both
  if ((ADULT.test(p) && !pc && rc) || (pc && !ADULT.test(p) && ADULT.test(r) && !rc)) return 'age'
  if (!pc && !rc) {
    if (MEN.test(p) && !WOMEN.test(p) && WOMEN.test(r) && !MEN.test(r)) return 'gender'
    if (WOMEN.test(p) && !MEN.test(p) && MEN.test(r) && !WOMEN.test(r)) return 'gender'
  }
  return null
}

const MATERIAL = ['wool', 'cotton', 'leather', 'suede', 'canvas', 'linen', 'silk', 'fleece', 'down']
// The listing never says what the product is: a "Franklin Pickleball" for a
// "Franklin Pickleball Paddle". Sporting goods only: drugstores leave out
// "body wash" or "moisturizer" all the time, and so do brands' own shops.
function unnamed(product, result) {
  if (!/^Sporting Goods/.test(result.site_section) || PUBLISHED.has(formatOf(product.title)) || ownShop(product, result) || sameCode(product, result)) return false
  const title = cleanTitle(product.title, product.brand)
  const head = headWord(title, new Set(tokens(title)), null)
  return !!head && !GENERIC.has(head) && !brandTokens(product.brand).includes(head) && !hasWord(new Set(tokens(result.title)), head)
}

// The first words after the brand usually name the model (Jetboil *Flash*,
// Scarlett *Solo*). Same brand, one of them missing and another in its place (Jetboil *MicroMo*):
// a different model. A set number both titles give settles it (LEGO 10309).
function otherModel(product, result) {
  if (!product.brand || !hasBrand(product, result)) return false
  const codes = (s) => normalize(s).split(' ').filter(w => /^\d{4,}$/.test(w) || /^(?=.*\d)(?=.*[a-z])[a-z0-9]{5,}$/.test(w))
  const theirs = new Set(codes(result.title))
  if (codes(product.title).some(c => theirs.has(c))) return false
  const brand = new Set(brandTokens(product.brand))
  const names = (w) => !brand.has(w) && !GENERIC.has(w) && !DESCRIPTOR.has(w) && !NUMBER.test(w)
  const model = tokens(cleanTitle(product.title, product.brand)).filter(names).slice(0, 2)
  const got = new Set(tokens(result.title))
  if (model.every(w => hasWord(got, w))) {
    // Same start, but it lacks what the product is and says two other things
    // ("Wooden Building Blocks", "Wooden Big Rig Building Set"), or it's in
    // another material ("Wool Runner", "Tree Runner")
    const all = tokens(cleanTitle(product.title, product.brand)), said = new Set(tokens(product.title))
    const extra = tokens(mainPart(result.title, said, null)).filter(w => !brand.has(w) && !DESCRIPTOR.has(w) && !NUMBER.test(w) && !hasWord(said, w))
    const lacks = all.filter(w => names(w) && !hasWord(got, w))
    if (lacks.length && extra.filter(names).length >= 2) return 'second'
    return MATERIAL.some(w => all.includes(w) && !got.has(w)) && extra.some(names) ? 'second' : false
  }
  const ours = new Set(tokens(product.title))
  if (!tokens(mainPart(result.title, ours, null)).some(w => names(w) && !hasWord(ours, w))) return false
  return hasWord(got, model[0]) ? 'second' : 'first' // which name word is missing
}

// Same author and series, another book: "Calm with the Very Hungry
// Caterpillar", or a different subtitle ("Dog Man: The Supa Epic Collection")
const EDITION = new Set('deluxe anniversary illustrated annotated special collector movie tie tv unabridged abridged revised updated expanded reissue signed standard international hardcover paperback mass market large print vol volume'.split(' ').map(stem))
function otherBook(product, result) {
  if (result.site_section !== 'Books') return false
  const ours = new Set([...tokens(product.title), ...brandTokens(product.brand)])
  const own = (ws) => ws.filter(w => !EDITION.has(w) && !DESCRIPTOR.has(w))
  if (own(tokens(mainPart(result.title, ours, null))).some(w => !hasWord(ours, w))) return true
  const subtitle = (s) => own(tokens(String(s || '').replace(/@/g, ': ').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/:\s+/).slice(1).join(' ')))
  const a = subtitle(product.title), b = subtitle(result.title)
  return a.length > 1 && b.length > 1 && !b.some(w => a.includes(w))
}

// A cooler, pack or tent in another size is a near match, not the same item
const SIZE = /(\d+(?:\.\d+)?)[ -]*(?:(qt|quarts?|gal|gallons?|persons?|l|liters?|inch|inches|in)\b|(["”″˝]))/gi
const sizesOf = (s) => [...String(s || '').matchAll(SIZE)].map(m => [Number(m[1]), m[3] ? 'i' : m[2][0].toLowerCase()])
const DRINKWARE = /\b(jars?|mugs?|tumblers?|bottles?|cups?|jugs?|flasks?|growlers?)\b/i
function otherSize(product, result) {
  // The baby lotion isn't the regular one
  if (!MEDIA.has(result.site_section) && /\bbaby\b/i.test(result.title) && !/\bbaby\b/i.test([product.title, product.brand, ...(product.categories || [])].join(' '))) return true
  // Nor is the kids' bottle, when the page never mentions kids
  if (!DISC_SHELF.has(result.site_section) && result.site_section !== 'Toys & Games' && formatOf(product.title) !== 'tabletop' && !sameCode(product, result) &&
    kidsOnly(result.title) && !CHILD.test(whoText([product.title, ...(product.categories || [])].join(' ')))) return true
  // Two set numbers (LEGO 75375, 75426)
  const codes = (s) => normalize(s).split(' ').filter(w => /^\d{5}$/.test(w))
  if (!MEDIA.has(result.site_section) && codes(product.title).length && codes(result.title).length && !sameCode(product, result)) return true
  const a = sizesOf(product.title), b = sizesOf(result.title)
  // A 14 oz mug isn't the 20 oz one (ounces of soap are just a bigger bottle)
  if (!MEDIA.has(result.site_section) && !/^Food/.test(result.site_section) && DRINKWARE.test(product.title) && DRINKWARE.test(result.title)) {
    const x = ouncesOf(product.title), y = ouncesOf(result.title)
    if (x && y && x !== y) return true
  }
  // The page gives inches and the listing doesn't say: can't be sure
  if (a.some(([, u]) => u === 'i') && !b.length) return true
  // Same unit in both, and no size in common
  const shared = a.filter(([, u]) => b.some(([, v]) => u === v))
  return shared.length > 0 && !shared.some(([n, u]) => b.some(([m, v]) => u === v && n === m))
}

const ADD_ON = / ((?<!hard |soft )covers?|cables?|buckets?|protein chips|(paddle|racket|racquet|bat|ski|snowboard|tent) bags?) /
// Things a product can only be one of. The first group's cap keeps it out
// of the popup too: a different medicine isn't a suggestion
const SLEEVE = / (short sleeve|long sleeve|sleeveless) /
const CONFLICTS = [
  [/ (ibuprofen|acetaminophen|naproxen|aspirin|diphenhydramine|loratadine|cetirizine|fexofenadine|famotidine|omeprazole) /, WEAK - 0.05],
  [SLEEVE, STRONG - 0.05],
  [/ (softgel|tablet|capsule|gumm)(?:s|y|ies)? /, STRONG + 0.02],
  [/ (wide|regular|narrow) mouth /, STRONG + 0.02],
  [/ (black|white|brown|green|red) (?:truffle|tea|pepper|peppercorn|rice|bean)s? /, STRONG + 0.02],
  [/ (slim|straight|relaxed|skinny|bootcut|boot cut) /, STRONG + 0.02],
  [/ (hammer drill|impact driver|impact wrench|drill driver) /, STRONG + 0.02],
]
const BODY_CARE = new Set('body lotion balm soap shampoo conditioner scrub deodorant'.split(' ').map(stem))

// The product's words that can name the item: "Short-Sleeve T-Shirt" isn't
// a pair of shorts
function itemWords(product, want) {
  const t = ' ' + normalize(product.title) + ' '
  const out = new Set(want)
  for (const w of ['short', 'long']) if (t.includes(' ' + w + ' sleeve')) out.delete(w)
  return out
}

// Bookstores list translations as "Author/Translated title / English title"
// or name the language: "(Spanish Edition)", "[TELUGU LANGUAGE EDITION]". Not
// a translation when the product page is for that edition too.
const LANGUAGE = 'spanish|espanol|french|german|italian|portuguese|polish|russian|ukrainian|arabic|hebrew|hindi|telugu|tamil|bengali|urdu|marathi|gujarati|malayalam|kannada|punjabi|chinese|japanese|korean|vietnamese|turkish|greek|dutch|swedish'
const IN_LANGUAGE = new RegExp(`[(\\[](in )?(${LANGUAGE})( language)?( edition)?[)\\]]|\\b(${LANGUAGE}) (language )?edition\\b|\\ben espa[ñn]ol\\b`, 'i')
const NAMES_LANGUAGE = new RegExp(` (${LANGUAGE}) `)
function isTranslation(product, result) {
  if (result.site_section !== 'Books') return false
  const title = String(result.title || '')
  if (NAMES_LANGUAGE.test(' ' + normalize(product.title) + ' ')) return false
  if (IN_LANGUAGE.test(title)) return true
  const m = title.match(/^[^/]+\/(\S.*?) \/ /)
  if (!m) return false
  const has = new Set(tokens(product.title))
  return tokens(m[1]).some(w => !has.has(w))
}
const OTHER_RELEASE = / (live|karaoke|tribute|remixe?s|remixed|drumless|demos|instrumentals?|unplugged|reforged|songs of|in the style of|as made famous) /

// The part of a result title that names the item. Bull Moose style titles
// ("Artist/Title@Format") use the part after the slash; feature lists after
// a comma or dash are dropped.
function mainPart(title, want, fmt) {
  let t = String(title || '').split('@')[0]
  if (t.includes('/')) {
    // "Artist/Album" and "Platform/Game" put the item after the slash, movies
    // ("Spirited Away/Studio Ghibli") before it
    const i = t.indexOf('/')
    const [a, b] = [t.slice(0, i), t.slice(i + 1)]
    const overlap = (x) => (want ? tokens(x).filter(w => want.has(w)).length : 0)
    t = fmt === 'video' ? a : fmt === 'game' ? b : overlap(a) > overlap(b) ? a : b
  }
  // Games and movies keep the part after a colon ("Barbie: It Takes Two")
  const media = fmt === 'video' || fmt === 'game'
  t = t.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(media ? /\s+[|–—-]\s+|,\s+/ : /\s+[|–—-]\s+|,\s+|:\s+/)[0]
  // "Mantis By Exploding Kittens": the part after "by" is the maker;
  // "Charcoal Grate for 14 inch Grills": the part after "for" is what it fits
  // (not in "Author/A Time For Grief", where it's all the title)
  return t.replace(String(title).includes('/') ? /\s+by\s+.*$/i : /\s+(by|for)\s+.*$/i, '')
}

// Words that mark a variant, add-on or spin-off of an item
const VARIANT = new Set(`expansion mini travel junior jr refill replacement accessory promo
  sleeve ornament keychain poster sticker patch coloring cookbook guide journal pack
  deck booster mount adapter strap charm figure plush stand rack holder`.split(/\s+/).map(stem))

// Words that wrap an item rather than name it ("Peeler Set", "Starter Kit")
const WRAPPER = new Set(`set kit box case cover collection pack bundle edition series
  stand bag holder refill accessory`.split(/\s+/).map(stem))
// ...but a bag or stand is the item itself when the product is one
const isWrapper = (w, want) => WRAPPER.has(w) && !want.has(w)

// Main noun of a result: the last word of its main part that isn't a
// color, size or number ("Cowboy Cut Straight Jeans" -> jean)
function headWord(title, want, fmt) {
  const ws = tokens(mainPart(title, want, fmt)).filter(w => !DESCRIPTOR.has(w) && !NUMBER.test(w) && !WRAPPER.has(w))
  return ws.length ? ws[ws.length - 1] : null
}

// Words stores use for the same thing
const SAME = [
  'shoe sneaker runner trainer', 'backpack daypack pack rucksack', 'bottle container flask',
  'hat beanie cap', 'jean denim dungaree', 'gen generation', 'hoodie sweatshirt',
  'multitool tool', 'pad note', 'tee shirt tshirt', 'pant trouser', 'sofa couch',
].map(g => new Set(g.split(' ').map(stem)))

// "multitool" vs "multi tool", "sneakers" vs "shoes": close enough
function hasWord(want, w) {
  if (want.has(w)) return true
  if (SAME.some(g => g.has(w) && [...want].some(x => g.has(x)))) return true
  return w.length >= 4 && [...want].some(x => x.length >= 4 && (x.includes(w) || w.includes(x)))
}

// Model numbers and sequels in the product title ("Air Max 270", "Switch 2")
// that the result doesn't have: a different model, so a near match at best
export function missingNumbers(product, result) {
  const nums = tokens(cleanTitle(product.title, product.brand)).filter(w => NUMBER.test(w))
  if (!nums.length) return false
  const got = new Set(tokens(result.title))
  return nums.some(n => !got.has(n))
}

// Game platform, so a PS5 game on Switch 2 counts as a near match
function platformOf(text) {
  const t = ' ' + normalize(text) + ' '
  if (/ (ps5|playstation 5) /.test(t)) return 'ps5'
  if (/ (ps4|playstation 4) /.test(t)) return 'ps4'
  if (/ switch 2 /.test(t)) return 'switch2'
  if (/ switch /.test(t)) return 'switch'
  if (/ xbox /.test(t)) return 'xbox'
  return null
}

// True when a result names the product's brand (for preferring an exact
// branded item over a generic swap)
export function hasBrand(product, result) {
  // "Stanley 1913" is Stanley: numbers in a brand name don't count
  const brand = productBrand(product).filter(w => !NUMBER.test(w))
  const full = brandTokens(product.brand)
  if (!brand.length) return false
  const words = new Set(tokens([result.title, result.store_name].join(' ')))
  if (brand.every(w => words.has(w))) return true
  // A tag counts when it names the brand ("lodge manufacturing co"), not when
  // it's a store's collection that mentions it ("method-shop" on Grove's own
  // body wash)
  return (result.tags || []).some(tag => {
    // Labeled brand tags ("brand-collection:teva", "vendor: Lodge") name it outright
    const ws = tokens(String(tag).replace(/^\s*(brand[-_ ]?collection|brand|vendor|maker|designer)\s*:/i, '')).filter(w => !NUMBER.test(w))
    return brand.every(w => ws.includes(w)) && ws.every(w => full.includes(w) || COMPANY.has(w))
  })
}
const COMPANY = new Set('co company inc corp corporation llc ltd manufacturing mfg brand brands usa the'.split(' '))

export function searchUrl(q, cat, source = SOURCES.worker) {
  return `${source.site}/?q=${encodeURIComponent(q)}` + (cat ? `&cat=${encodeURIComponent(cat)}` : '')
}

// Brands of more than one word, for titles that come without a brand
const LONG_BRANDS = ['darn tough', 'the north face', 'new balance', 'under armour', 'hydro flask',
  'yankee candle', 'burt bees', 'red wing', 'la sportiva', 'black diamond', 'sea to summit', 'big agnes', 'outdoor research',
  'mountain hardwear', 'dr martens', 'dr bronner', 'klean kanteen', 'le creuset', 'instant pot', 'melissa doug', 'fisher price',
  'hot wheels', 'ray ban', 'life is good', 'eagles nest outfitters']

// Stores space model numbers their own way: "MDR7506", "MDR-7506", "MDR 7506".
// Rewrites a listing's title the way the page has it, for comparing.
function asPageWrites(title, pageTitle) {
  const words = String(pageTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
  const page = new Set(words)
  const pairs = new Map()
  for (let i = 0; i + 1 < words.length; i++) if (/^[a-z]+$/.test(words[i]) && /\d/.test(words[i + 1])) pairs.set(words[i] + words[i + 1], words[i] + ' ' + words[i + 1])
  return String(title || '')
    .replace(/\b([a-z]+)[- ]([a-z]{0,2}\d+[a-z]*)\b/gi, (all, a, b) => (page.has((a + b).toLowerCase()) ? a + b : all))
    .replace(/\b[a-z]+\d+[a-z]*\b/gi, (w) => (!page.has(w.toLowerCase()) && pairs.get(w.toLowerCase())) || w)
}

// Runs the whole match against a search function (q) => results[].
// Returns { kind: 'swap'|'near'|'item'|'none', strong, query, matches[] (up to
// three to show), more (are there others), openUrl (the search behind "More
// options"), label }
// source: which kind of shop is searched (SOURCES.worker unless given)
export async function findMatches(product, swapTypes, searchAll, source = SOURCES.worker) {
  const result = await match(product, swapTypes, async (q) => (await searchAll(q)).map(r => {
    const title = asPageWrites(r.title, product.title)
    return title === r.title ? r : { ...r, title, listed: r.title }
  }), source)
  // Show each listing's own title
  return { ...result, matches: result.matches.map(({ listed, ...r }) => (listed ? { ...r, title: listed } : r)) }
}
async function match(product, swapTypes, searchAll, source) {
  const search = async (q) => (await searchAll(q)).filter(sellable(product))
  // The company's full name, which shops leave off
  if (/^darn tough vermont\b/i.test(product.title)) product = { ...product, title: product.title.replace(/ vermont/i, '') }
  // Walmart gives a record's label as its brand ("Epic"): the artist is in the
  // title ("Michael Jackson - Thriller - Vinyl")
  const parts = product.title.split(/\s-\s/)
  if (parts.length > 1 && RECORD_PAGE.test(product.title) && (parts.length > 2 || (product.categories || []).some(c => /^music/i.test(c))) &&
    !brandTokens(product.brand).some(w => tokens(product.title).includes(w)) && tokens(parts[0]).length) product = { ...product, brand: parts[0].trim() }
  // Amazon doesn't always name the brand, but its titles nearly always start
  // with it ("LEGO Botanicals...", "Darn Tough Vermont Men's...")
  if (!product.brand && (/(^|\.)amazon(\.|$)/.test(product.site || '') || product.source === 'heading') && !formatOf(product.title)) {
    const first = tokens(product.title)[0]
    const long = LONG_BRANDS.find(b => normalize(product.title).startsWith(b + ' '))
    if (long) product = { ...product, brand: long, guessed: true }
    else if (first && !GENERIC.has(first) && !DESCRIPTOR.has(first) && !NUMBER.test(first)) product = { ...product, brand: first, guessed: true }
  }
  const swap = detectSwap(product, swapTypes)
  if (!swap) return findItem(product, search, source)
  // Branded swap items (Carhartt tee, Darn Tough socks): the same item from a
  // worker-owned store beats a generic swap when it exists. Both lookups start
  // at the same time, and each answer is used as soon as it's enough to decide.
  const sq = swapQueries(product, swap)
  const swapSearches = sq.map(q => search(q).catch(() => []))
  // The same brand's own shirts or socks come before other brands' ones
  const brand = productBrand(product)
  const brandSearches = brand.length ? sq.slice(0, 3).map(q => search([...brand, q].join(' ')).catch(() => [])) : []
  const item = product.brand ? await findItem(product, search, source) : null
  if (item?.strong && hasBrand(product, item.matches[0])) return item
  // cat: keep the swap to one site section ("jam" also finds records)
  const cat = swapCat(swap, source)
  if (swap.cat && !cat) return item || findItem(product, search, source)
  const keep = swapKeeps(swap, cat)
  const sleeve = (s) => (' ' + normalize(s) + ' ').match(SLEEVE)?.[1]
  const fits = (r) => keep(r) && r.available !== false && hasBrand(product, r) && !differentWho(product, r) &&
    !(sleeve(product.title) && sleeve(r.title) && sleeve(product.title) !== sleeve(r.title))
  const own = new Map()
  for (const [k, found] of brandSearches.entries()) {
    for (const r of (await found).filter(fits)) if (!own.has(r.url)) own.set(r.url, { ...r, score: null })
    if (own.size >= 3) {
      return {
        kind: 'swap', strong: true, query: [...brand, sq[k]].join(' '), label: swap.label.replace(/worker-owned/g, source.adj),
        // Closest first (not the flame-resistant one for a plain tee)
        ...topThree([...own.values()].sort((a, b) => scoreResult(product, b) - scoreResult(product, a))),
        openUrl: searchUrl([...brand, sq[k]].join(' '), cat && cat[1], source),
      }
    }
  }
  // Three in stock, or failing that the first search with anything in stock
  let few = null
  for (const [k, q] of sq.entries()) {
    // Never kids' socks for grown-ups; kids' and the other cut go last
    const last = (r) => (differentWho(product, r) ? 1 : 0) + (kidsOnly(r.title) && !kidsOnly(product.title) ? 2 : 0)
    const results = (await swapSearches[k]).filter(r => keep(r) && differentWho(product, r) !== 'age' && (!forKids(product, swap) || kidsOnly(r.title))).sort((a, b) => last(a) - last(b))
    const inStock = results.filter(r => r.available !== false).length
    if (results.length < 3 || !inStock) continue
    const answer = {
      kind: 'swap', strong: true, query: q, label: swap.label.replace(/worker-owned/g, source.adj),
      ...topThree(results.map(r => ({ ...r, score: null }))),
      openUrl: searchUrl(q, cat && cat[1], source),
    }
    if (inStock >= 3) return answer
    few ||= answer
  }
  if (few) return few
  return item || findItem(product, search, source)
}

// Search words for a near match: the product's words that the best match
// shares ("Mr. Coffee 12-Cup Programmable Coffee Maker" + "GE 10 Cup
// Programmable Coffee Maker" -> "coffee cup maker programmable"). The best
// match has them all, so the search is never empty.
function nearQuery(product, best) {
  const got = new Set(tokens(best.title))
  const shared = tokens(cleanTitle(product.title, product.brand), { forQuery: true })
    .filter((w, i, a) => got.has(w) && a.indexOf(w) === i)
  return shared.length >= 2 ? shared.slice(0, 5).join(' ') : null
}

// What the popup lists: the best three in stock, and whether there are more
// behind "More options"
const SHOW = 3
function topThree(results) {
  const inStock = results.filter(r => r.available !== false)
  return { matches: inStock.slice(0, SHOW), more: inStock.length > SHOW }
}

// The release a listing is: an LP isn't the CD, or the Blu-ray Audio
function pressing(text) {
  const t = ' ' + normalize(text) + ' '
  if (/ (blu ?ray audio|sacd|dvd audio) /.test(t)) return 'hi-res'
  if (/ (vinyl|\d?lp|180g|45 ?rpm) /.test(t)) return 'vinyl'
  if (/ (4k|uhd) /.test(t)) return '4k'
  if (/ blu ?ray /.test(t)) return 'blu-ray'
  if (/ dvd /.test(t)) return 'dvd'
  if (/ \d?cd /.test(t)) return 'cd'
  if (/ cassette /.test(t)) return 'cassette'
  return null
}
const ouncesOf = (s) => { const m = String(s || '').match(/(\d+(?:\.\d+)?)[ -]*(?:fl\.? *)?(?:oz|ounces?)\b/i); return m && Number(m[1]) }

// Words that don't make a listing another item: colors, and ways of saying
// what it is
const COLORS = new Set(tokens('black white red blue green grey gray navy brown tan pink purple yellow orange beige cream olive silver gold clear'))
const PLAIN = new Set(tokens([...COLORS].join(' ') + ' natural men mens women womens unisex adult new oz ounce fl lb inch in size pack count ct styles colors may vary assorted ' +
  'novel book paperback hardcover board game vinyl lp 1lp 2lp 3lp cd 2cd dvd blu ray bluray edition the a of and with for by'))
// The part of a record's title that only names the pressing: "(Smoke Vinyl)"
const PRESSING_NOTE = /\([^)]*\b(vinyl|lp|cd|edition|reissue|import|exclusive|anniversary)\b[^)]*\)/gi

// Is this listing the same thing as the best one? It can't add anything that
// neither the product nor the best listing mentions (a tote bag of the book,
// a graphic novel, a lined version), or lack a word both of them have (a
// bottle's cap without the bottle).
function sameAs(anchor, r, product) {
  const words = (x) => tokens(x.site_section === 'Music' ? x.title.replace(PRESSING_NOTE, ' ').replace(/\b\d{6,}\b/g, ' ') : x.title)
  const mine = new Set(words(r)), its = new Set(words(anchor))
  const asked = new Set(tokens(product.title))
  const plain = new Set([...PLAIN, ...tokens(product.brand || ''), ...tokens(r.store_name || ''), ...tokens(anchor.store_name || '')])
  for (const w of mine) if (!plain.has(w) && !its.has(w) && !asked.has(w)) return false
  for (const w of its) if (!plain.has(w) && asked.has(w) && !mine.has(w)) return false
  if (['Music', 'Books', 'Movies', 'Movies & TV'].includes(r.site_section)) return true
  // Brown rice isn't white rice, when the product says which
  if ([...asked].some(w => COLORS.has(w)) && [...mine].some(w => COLORS.has(w) && !asked.has(w))) return false
  // Another pack size, set number or length
  const numbers = (t) => (String(t).match(/\d+(\.\d+)?/g) || []).map(Number)
  const known = new Set([...numbers(product.title), ...numbers(anchor.title)])
  return numbers(r.title).every(n => known.has(n))
}

// Every listing of the same item, cheapest first
function sameItems(product, pool, best, isSame) {
  let all = pool.filter(r => r.url === best.url || (r.score >= GREEN && isSame(r)))
  const keepIfAny = (fits) => { const some = all.filter(fits); if (some.length) all = some }
  // The release or size on the page goes ahead of any other
  const release = pressing(product.title)
  if (release) keepIfAny(r => pressing(r.title) === release)
  const oz = ouncesOf(product.title)
  if (oz) keepIfAny(r => ouncesOf(r.title) === oz)
  const anchor = all.find(r => r.url === best.url) || all[0] // sorted best first
  const price = (r) => (Number(r.price) > 0 ? Number(r.price) : Infinity)
  const seen = new Set()
  return all
    .filter(r => r.url === anchor.url || (pressing(r.title) === pressing(anchor.title) && ouncesOf(r.title) === ouncesOf(anchor.title) && sameAs(anchor, r, product)))
    .sort((a, b) => price(a) - price(b) || b.score - a.score)
    // The same listing twice (colors, sizes, or one shop under two names:
    // "Gimme! Coffee" and "Gimme Coffee Cooperative"): keep the cheapest
    .filter(r => {
      const k = normalize(r.store_name).split(' ')[0] + '|' + normalize(r.title)
      return !seen.has(k) && seen.add(k)
    })
}

// Share of words two full titles have in common (nothing stripped)
function closeness(product, r) {
  if (!r.title) return 0
  const a = new Set(tokens(product.title)), b = new Set(tokens(r.title))
  const both = [...a].filter(w => b.has(w)).length
  return both / (a.size + b.size - both || 1)
}

// A shopping search (Google Shopping) for a kind of thing, "yoga mat" or
// "backpack": when several results are that thing, open the whole list
// instead of picking one. A search for one particular thing goes on as usual.
const MEDIA = new Set(['Books', 'Music', 'Movies', 'Movies & TV'])
async function findKind(product, search, source) {
  const words = tokens(product.title)
  const last = words[words.length - 1]
  if (!last) return null
  const q = normalize(product.title)
  const results = await search(q).catch(() => [])
  const fits = results.filter(r => {
    if (MEDIA.has(r.site_section)) return false
    const got = new Set(tokens(r.title))
    // A laptop bag isn't a laptop
    if ([...VARIANT, ...WRAPPER].some(w => got.has(w) && !words.includes(w))) return false
    if (/\b(packs?|cover)\b/i.test(r.title) && !/\b(packs?|cover)\b/i.test(product.title)) return false
    return words.every(w => got.has(w)) && headWord(r.title, new Set(words), null) === last
  })
  if (fits.length < 3) return null
  return {
    kind: 'near', strong: true, query: q, label: `“${product.title.trim()}” at ${source.adj} shops`,
    ...topThree(fits.map(r => ({ ...r, score: null }))), openUrl: searchUrl(q, null, source),
  }
}

async function findItem(product, search, source = SOURCES.worker) {
  if (product.search) {
    // "gift for mom" doesn't say what to look for
    if (/\bgifts?\s+(for|ideas?)\b/i.test(product.title)) return { kind: 'none', strong: false, matches: [] }
    const kind = await findKind(product, search, source)
    if (kind) return kind
  }
  let best = { score: 0 }
  let bestQuery = null
  let pool = new Map()
  // All searches start at once, then are read most-specific first, stopping
  // at the first strong match without waiting for the broader ones
  const qs = itemQueries(product)
  const searches = qs.map(q => search(q).catch(() => []))
  const add = (results, judge, q) => {
    for (const r of results) {
      if (r.available === false) continue // sold out
      const score = scoreResult(product, r)
      if (!pool.has(r.url) || pool.get(r.url).score < score) pool.set(r.url, { ...r, score })
      // Ties (often two editions both scoring 1) go to the listing whose
      // whole title is closest: "Project Hail Mary (Deluxe Edition)" beats
      // the Spanish "Proyecto Hail Mary / Project Hail Mary"
      // ...after the right one for whoever it's for (the women's boot)
      const wrong = differentWho(product, r) ? 1 : 0, worse = best.title && differentWho(product, best) ? 1 : 0
      if (judge && (score > best.score || (score === best.score && (wrong < worse || (wrong === worse && closeness(product, r) > closeness(product, best)))))) {
        best = { ...r, score }; bestQuery = q
      }
    }
  }
  let k = 0
  for (; k < qs.length; k++) {
    add(await searches[k], true, qs[k])
    // The wrong model or the kids' version: keep looking for the right one
    if (best.score >= STRONG && !differentWho(product, best) && !otherModel(product, best) && !otherSize(product, best) && !otherWeight(product, best) && !otherTier(product, best) && !largePrint(product, best) && !otherGame(product, best) && !missingNumbers(product, best)) break
  }
  // The broader searches may know other shops with the same item. They were
  // started together, so give them a moment, but don't hold up the answer
  const rest = searches.slice(k + 1)
  if (rest.length) {
    const enough = new Promise(done => setTimeout(done, 300))
    await Promise.all(rest.map(p => Promise.race([p.then(rs => add(rs, false)), enough])))
  }

  const matches = [...pool.values()]
    .filter(r => r.score >= WEAK)
    .sort((a, b) => b.score - a.score || closeness(product, b) - closeness(product, a))
  if (!matches.length) return { kind: 'none', strong: false, matches: [] }
  const strong = best.score >= STRONG
  // Same item from the same brand (or the book's author): green, open it.
  // A close match from another brand (Jif -> Once Again peanut butter) is a
  // near match: orange, open the search so there's a choice.
  const pfmt = formatOf(product.title)
  const pp = platformOf(product.title)
  const isSame = (r) => {
    // The set number settles it (LEGO 10696)
    if (sameCode(product, r) && hasBrand(product, r) && r.score >= STRONG) return true
    const brandMiss = product.brand && !RECORD_LABEL.test(product.brand) && !PUBLISHED.has(pfmt) && !hasBrand(product, r)
    const otherPlatform = pp && platformOf(r.title) && platformOf(r.title) !== pp
    // Borderline scores are often another model from the same brand; only
    // the brand's own shop gets the benefit of the doubt
    const ownShop = product.brand && hasWord(new Set(tokens(r.store_name || '')), productBrand(product)[0] || '~')
    const borderline = r.score < GREEN && !ownShop && !PUBLISHED.has(pfmt)
    return !(brandMiss || otherPlatform || borderline || missingNumbers(product, r) ||
      differentWho(product, r) || otherModel(product, r) || otherSize(product, r) || otherWeight(product, r) || otherTier(product, r) || largePrint(product, r) || unnamed(product, r) || otherGame(product, r) ||
      // Nobody names the brand in a search, so a listing without one of its
      // words ("lodge", "owala") may be anyone's
      (product.search && tokens(product.title).some(w => !hasWord(new Set(tokens(r.title)), w))) ||
      // A one-word search ("records") never means one particular item
      (product.search && sumWeights(new Set(tokens(product.title))) <= 1.3))
  }
  // The exact item can turn up in a later search than the first near match
  if (strong && !isSame(best)) best = matches.find(r => r.score >= GREEN && r.score > best.score && isSame(r)) || best
  if (strong && !isSame(best)) {
    // The size on the page goes first (the 40 oz bottle), and the women's
    // version goes after the men's on a men's page
    const oz = ouncesOf(product.title)
    const rank = (r) => r.score + (oz && ouncesOf(r.title) === oz ? 0.1 : 0) - (differentWho(product, r) ? 0.3 : 0)
    return {
      kind: 'near', strong, query: bestQuery, ...topThree([...matches].sort((a, b) => rank(b) - rank(a))),
      label: `Similar from ${source.adj} shops`,
      openUrl: searchUrl(nearQuery(product, best) || bestQuery, null, source),
    }
  }
  if (strong) {
    const same = sameItems(product, matches, best, isSame)
    return {
      kind: 'item', strong, query: bestQuery, matches: same.slice(0, SHOW),
      more: matches.length > Math.min(same.length, SHOW), openUrl: searchUrl(bestQuery, null, source),
    }
  }
  return { kind: 'item', strong, query: bestQuery, ...topThree(matches), openUrl: searchUrl(bestQuery, null, source) }
}
