// Store names in product search. The product index only knows titles and tags,
// so "equal exchange coffee" found nothing. This spots a store's name in the
// query, for a link above the results and that store's products in them.
import { searchProducts } from './search.js'

const SUFFIX = new Set(['coop', 'collective', 'company', 'co', 'inc', 'llc', 'shop', 'usa'])
const plain = w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w

function tokens(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['\u2019_]/g, '')
    .replace(/\bco[-\s]?op(erative)?s?\b/g, 'coop')
    .split(/[^a-z0-9]+/)
    .filter(w => w && w !== 'and' && w !== 'the')
}

// "Equal Exchange" -> [equal, exchange]; "Gimme Coffee Cooperative" -> [gimme, coffee]
function coreOf(words) {
  const core = [...words]
  while (core.length > 1 && SUFFIX.has(core[core.length - 1])) core.pop()
  return core
}

// names: every store and directory company. A name with a tail after a dash or
// slash ("Worx Printing — Shop") also answers to the part before it.
export function buildStoreNames(products, companyNames = []) {
  const byStore = new Map()
  for (const p of products) {
    if (!byStore.has(p.store_name)) byStore.set(p.store_name, [])
    byStore.get(p.store_name).push(p.id)
  }
  const names = [...new Set([...byStore.keys(), ...companyNames])].map(name => {
    const all = tokens(name)
    return { name, all: all.map(plain).join(' '), core: coreOf(tokens(name.split(/ [—–/] /)[0])).map(plain) }
  })
  return { byStore, names }
}

const startsWith = (long, short) => short.every((w, i) => long[i] === w)

// Is this phrase mostly a store's name, or an ordinary word in product titles
// ("jam", "artisans", "rock")? Counts the titles and tags that have it.
function isOrdinary(phrase, store, max, products, index) {
  let own = 0, others = 0
  for (const r of index.search(phrase, { prefix: false, fuzzy: false, combineWith: 'AND' })) {
    if (products[r.id].store_name === store) own++
    else others++
  }
  return others >= max && others >= own
}

// Returns [{ name, full, rest }]: full = the whole name was typed, rest = the
// other words of the query ("coffee" in "equal exchange coffee").
export function matchStores(query, { names, byStore }, products, index) {
  // "bob's red mill employee owned" is a search for the store
  const raw = tokens(query.replace(/\b(worker|employee)[-\s]owned\b|\besop\b/gi, ' '))
  const words = raw.map(plain)
  if (!words.length) return []
  const typed = words.join(' ')
  const joined = coreOf(words).join('')
  const full = [], part = []
  for (const { name, all, core } of names) {
    if (typed === all && (core.length > 1 || all !== core[0])) { full.push({ name, core, full: true, rest: '' }); continue }
    let rest = null
    if (coreOf(words).join(' ') === core.join(' ') || (joined.length > 5 && joined === core.join(''))) rest = []
    else if (words.length > core.length && startsWith(words, core)) rest = raw.slice(core.length)
    else if (words.length > core.length && startsWith(words.slice(-core.length), core)) rest = raw.slice(0, -core.length)
    if (rest) {
      if (core.join('').length < 4 || isOrdinary(core.join(' '), name, 8, products, index)) continue
      full.push({ name, core, full: true, rest: rest.filter(w => !SUFFIX.has(w)).join(' ') })
      continue
    }
    // Part of the name: its first word has to be there, and be unusual
    if (words[0] !== core[0]) continue
    let run = 0
    while (run < core.length && words[run] === core[run]) run++
    const inName = words.every(w => core.includes(w))
    const phrase = (inName ? words : words.slice(0, run)).join(' ')
    if (phrase.length < 4 || isOrdinary(phrase, name, 15, products, index)) continue
    part.push({ name, core, full: false, rest: inName ? '' : raw.slice(run).join(' ') })
  }
  const found = full.length ? full : part
  // The same company listed twice: keep the one with products
  const best = new Map()
  for (const m of found) {
    const key = m.core.join(' ')
    if (!best.has(key) || (!byStore.has(best.get(key).name) && byStore.has(m.name))) best.set(key, m)
  }
  const out = [...best.values()].sort((a, b) => b.core.length - a.core.length)
  return out.length > 2 ? [] : out.map(({ name, full, rest }) => ({ name, full, rest }))
}

// Product search that knows store names. Without one in the query the results
// are exactly searchProducts'. With the whole name, the store's products come
// first; with part of it, they go after the usual results.
export function searchWithStores(query, products, index, storeNames) {
  const base = searchProducts(query, products, index)
  const stores = matchStores(query, storeNames, products, index)
  const main = stores.find(s => storeNames.byStore.has(s.name))
  if (!main || (!main.full && main.rest)) return { results: base, stores }
  const own = main.rest
    ? searchProducts(main.rest, products, index).filter(p => p.store_name === main.name)
    : storeNames.byStore.get(main.name).map(id => products[id]).filter(p => p.available !== false)
        .sort((a, b) => (a.unsure ? 1 : 0) - (b.unsure ? 1 : 0))
  const lead = main.full ? base.filter(p => p.store_name === main.name) : base
  return { results: [...new Set([...lead, ...own, ...base])], stores }
}
