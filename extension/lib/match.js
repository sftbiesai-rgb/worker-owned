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
  if (seg && i === 0 && segs.length > 1 && tokens(seg).length <= 3 && /\s[-–—|]\s/.test(t)) t = seg + ' ' + segs[1]
  else if (seg && tokens(seg).length >= 2) t = seg
  return t
}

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
  return [...new Set(qs)].slice(0, 6)
}

// Words that name a kind of thing rather than the thing itself. Sharing them
// ("board game", "running shoe") says little, so they count for less.
const GENERIC = new Set(`game board card puzzle toy shoe sneaker boot sandal shirt tshirt tee
  jacket coat pant jean short sock hat cap glove bag backpack bottle cup mug tumbler
  kit tool set case cover box bar original classic scent edition deluxe collection
  series volume vol part record album soundtrack movie film season complete player
  running hiking walking training indoor outdoor sleeve long fit regular pocket
  crew fleece sweater hoodie dress top cotton wool organic natural`.split(/\s+/).filter(Boolean).map(stem))
const weight = (w) => (GENERIC.has(w) || DESCRIPTOR.has(w) ? 0.3 : 1)
const sumWeights = (ws) => [...ws].reduce((s, w) => s + weight(w), 0)

// How well a search result matches the product: weighted share of the
// product's title words found in the result title (and vice versa), plus a
// bonus when the brand (or a book's author) shows up in the result.
export function scoreResult(product, result) {
  const want = new Set(tokens(cleanTitle(product.title, product.brand)))
  // Brand words not already in the title, e.g. the author of a book
  const extraBrand = productBrand(product).filter(w => !want.has(w))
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
  if (extraBrand.length) {
    const resultWords = new Set(tokens([result.title, ...(result.tags || [])].join(' ')))
    const brandHits = extraBrand.filter(w => resultWords.has(w)).length
    score += 0.15 * (brandHits / extraBrand.length)
    // Short titles ("Becoming", "Blonde", "Kind of Blue") match all kinds of
    // things; without the author or artist they can't be a strong match.
    // (Games and movies list the publisher or studio, which stores leave out)
    const pfmt = formatOf(product.title)
    if (!brandHits && sumWeights(want) <= 3 && !PUBLISHED.has(pfmt)) score = Math.min(score, STRONG - 0.05)
  }
  // Short titles need a tight match on the result's main part: "Dune" isn't
  // "Children of Dune"
  if (sumWeights(want) <= 3) {
    const main = new Set(tokens(mainPart(result.title, want, formatOf(product.title))).filter(w => !extraBrand.includes(w)))
    const mainHit = [...main].filter(w => want.has(w))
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
  if (head && !hasWord(itemWords(product, want), head)) score = Math.min(score * 0.6, STRONG - 0.05)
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
  // One meaningful word in common and a different brand is a coincidence:
  // OLIPOP "Orange Cream" soda and a deodorant cream
  if (extraBrand.length && sumWeights(want) <= 1.3 && !PUBLISHED.has(pf) && !hasBrand(product, result)) score = Math.min(score, WEAK - 0.05)
  return Math.min(1, score)
}

// Things a product can only be one of. The first group's cap keeps it out
// of the popup too: a different medicine isn't a suggestion
const CONFLICTS = [
  [/ (ibuprofen|acetaminophen|naproxen|aspirin|diphenhydramine|loratadine|cetirizine|fexofenadine|famotidine|omeprazole) /, WEAK - 0.05],
  [/ (short sleeve|long sleeve|sleeveless) /, STRONG - 0.05],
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
const OTHER_RELEASE = / (live|karaoke|tribute|remixe?s|remixed|demos|instrumentals?|unplugged|reforged|songs of|in the style of|as made famous) /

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
  return t.replace(/\s+(by|for)\s+.*$/i, '')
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

// Runs the whole match against a search function (q) => results[].
// Returns { kind: 'swap'|'item'|'none', strong, query, matches[], openUrl, label }
// source: which kind of shop is searched (SOURCES.worker unless given)
export async function findMatches(product, swapTypes, search, source = SOURCES.worker) {
  const swap = detectSwap(product, swapTypes)
  if (!swap) return findItem(product, search, source)
  // Branded swap items (Carhartt tee, Darn Tough socks): the same item from a
  // worker-owned store beats a generic swap when it exists. Both lookups start
  // at the same time, and each answer is used as soon as it's enough to decide.
  const sq = swapQueries(product, swap)
  const swapSearches = sq.map(q => search(q).catch(() => []))
  const item = product.brand ? await findItem(product, search, source) : null
  if (item?.strong && hasBrand(product, item.matches[0])) return item
  // cat: keep the swap to one site section ("jam" also finds records)
  const cat = swapCat(swap, source)
  if (swap.cat && !cat) return item || findItem(product, search, source)
  const keep = swapKeeps(swap, cat)
  for (const [k, q] of sq.entries()) {
    const results = (await swapSearches[k]).filter(keep)
    if (results.length >= 3) {
      return {
        kind: 'swap', strong: true, query: q, label: swap.label.replace(/worker-owned/g, source.adj),
        matches: results.slice(0, 5).map(r => ({ ...r, score: null })),
        openUrl: searchUrl(q, cat && cat[1], source),
      }
    }
  }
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

// Share of words two full titles have in common (nothing stripped)
function closeness(product, r) {
  if (!r.title) return 0
  const a = new Set(tokens(product.title)), b = new Set(tokens(r.title))
  const both = [...a].filter(w => b.has(w)).length
  return both / (a.size + b.size - both || 1)
}

async function findItem(product, search, source = SOURCES.worker) {
  let best = { score: 0 }
  let bestQuery = null
  let pool = new Map()
  // All searches start at once, then are read most-specific first, stopping
  // at the first strong match without waiting for the broader ones
  const qs = itemQueries(product)
  const searches = qs.map(q => search(q).catch(() => []))
  for (const [k, q] of qs.entries()) {
    const results = await searches[k]
    for (const r of results) {
      const score = scoreResult(product, r)
      if (!pool.has(r.url) || pool.get(r.url).score < score) pool.set(r.url, { ...r, score })
      // Ties (often two editions both scoring 1) go to the listing whose
      // whole title is closest: "Project Hail Mary (Deluxe Edition)" beats
      // the Spanish "Proyecto Hail Mary / Project Hail Mary"
      if (score > best.score || (score === best.score && closeness(product, r) > closeness(product, best))) {
        best = { ...r, score }; bestQuery = q
      }
    }
    if (best.score >= STRONG) break
  }

  const matches = [...pool.values()]
    .filter(r => r.score >= WEAK)
    .sort((a, b) => b.score - a.score || closeness(product, b) - closeness(product, a))
    .slice(0, 5)
  if (!matches.length) return { kind: 'none', strong: false, matches: [] }
  const strong = best.score >= STRONG
  // Same item from the same brand (or the book's author): green, open it.
  // A close match from another brand (Jif -> Once Again peanut butter) is a
  // near match: orange, open the search so there's a choice.
  const pfmt = formatOf(product.title)
  const brandMiss = product.brand && !RECORD_LABEL.test(product.brand) && !PUBLISHED.has(pfmt) && !hasBrand(product, best)
  const pp = platformOf(product.title)
  const otherPlatform = pp && platformOf(best.title) && platformOf(best.title) !== pp
  // Borderline scores are often another model from the same brand; only
  // the brand's own shop gets the benefit of the doubt
  const ownShop = product.brand && hasWord(new Set(tokens(best.store_name || '')), productBrand(product)[0] || '~')
  const borderline = best.score < GREEN && !ownShop && !PUBLISHED.has(pfmt)
  if (strong && (brandMiss || otherPlatform || borderline || missingNumbers(product, best))) {
    return {
      kind: 'near', strong, query: bestQuery, matches,
      label: `Similar from ${source.adj} shops`,
      openUrl: searchUrl(nearQuery(product, best) || bestQuery, null, source),
    }
  }
  return {
    kind: 'item', strong, query: bestQuery, matches,
    openUrl: strong ? best.url : searchUrl(bestQuery, null, source),
  }
}
