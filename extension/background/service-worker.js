// Service worker: gets product info from the content script, looks for the
// same item (or the same kind of thing) on workerowned.info, and lights up
// the toolbar icon.
//
//   same item     -> green badge; the popup lists who has it, cheapest first
//   near match    -> (coffee, socks...) orange badge; the popup lists the best few
//   weaker match  -> badge lit; clicking opens the popup with alternatives
//   category only -> no badge; the popup offers the category page
//   nothing       -> no badge
//
// People choose which kinds of shop to search (worker owned, purpose owned,
// local; worker owned only by default). The badge shape says which kind has
// a match (✓ worker, ▲ purpose, ■ local); with several, it shows each
// shape and a click opens the popup with each kind's results.

import { findMatches, withoutBlocked, SITE, SOURCES, SOURCE_IDS, DEFAULT_SOURCES, chosenSources, levelOf, LEVELS, LEVEL_COLOR, SMALL_SHAPE } from '../lib/match.js'
import { countCheck, countClick, sendCounts } from '../lib/counts.js'

const API = `${SITE}/api/search`
const apiOf = (source) => `${source.site}/api/search`
const MAP_URL = `${SITE}/data/category-map.json`
const MAP_KEY = 'categoryMap'
const MAP_TTL = 60 * 60 * 1000
const RESULT_TTL = 24 * 60 * 60 * 1000


// --- category map (swap table, skip list, Amazon categories) ---

// Whatever copy is on hand is used right away, so a lookup never waits for
// this file; an old copy is refreshed in the background for the next page.
let categoryMap = null
let mapFetchedAt = 0
let mapRefresh = null
async function loadCategoryMap() {
  if (!categoryMap) {
    const cached = (await chrome.storage.local.get(MAP_KEY))[MAP_KEY]
    if (cached) {
      categoryMap = cached.data
      mapFetchedAt = cached.fetchedAt
    } else {
      const resp = await fetch(chrome.runtime.getURL('data/category-map.json'))
      categoryMap ||= await resp.json()
    }
  }
  if (Date.now() - mapFetchedAt > MAP_TTL) refreshCategoryMap()
  return categoryMap
}

function refreshCategoryMap() {
  // no-cache: the site lets browsers keep /data/ files for a day; always
  // check with the site (a quick "not modified" when nothing changed)
  mapRefresh ||= fetch(MAP_URL, { cache: 'no-cache' }).then(async resp => {
    if (!resp.ok) return
    categoryMap = await resp.json()
    mapFetchedAt = Date.now()
    await chrome.storage.local.set({ [MAP_KEY]: { data: categoryMap, fetchedAt: mapFetchedAt } })
  }).catch(() => { /* offline: keep the copy we have */ }).finally(() => { mapRefresh = null })
}

function isSkipped(site, map) {
  const skip = map.skipDomains || []
  return skip.some(d => site === d || site.endsWith('.' + d))
}

function findSection(categories, map) {
  const amazon = map.amazonCategories || {}
  for (const cat of categories || []) {
    const slug = amazon[cat]
    if (slug && map.sections[slug]) return { slug, ...map.sections[slug] }
  }
  return null
}

// --- search ---

// Holds the searches themselves, so one still under way is shared too
const searchCache = new Map()
function search(source, q) {
  const ck = source.id + '|' + q
  if (searchCache.has(ck)) return searchCache.get(ck)
  if (searchCache.size > 200) searchCache.clear()
  const ask = () => fetch(`${apiOf(source)}?q=${encodeURIComponent(q)}&limit=20`, { signal: AbortSignal.timeout(12000) }).then(async resp => {
    if (!resp.ok) throw new Error('search ' + resp.status)
    return ((await resp.json()).results || []).slice(0, 20)
  })
  // A blip in the connection fails right away: try twice more before giving
  // up, or the icon stays dark on a page that has a match
  const started = Date.now()
  const again = (ms) => (e) => {
    if (Date.now() - started > 5000) throw e
    return new Promise(r => setTimeout(r, ms)).then(ask)
  }
  const found = ask().catch(again(500)).catch(again(1500))
  searchCache.set(ck, found)
  found.catch(() => searchCache.delete(ck))
  return found
}

// Saved results are per product and per set of kinds searched
const resultKey = (key, ids) => 'r_' + ids.join('+') + '_' + key
async function getCachedResult(key, ids, map) {
  const k = resultKey(key, ids)
  const entry = (await chrome.storage.local.get(k))[k]
  if (entry && entry.bySource && Date.now() - entry.timestamp < RESULT_TTL && entry.mapVersion === map.version) return entry
  return null
}

// Sums up each kind's match into what the badge and a click do:
//   found:  kinds with any match, the closest first
//   strongs: kinds that light the badge: the closest ones, if they're strong
// and copies the leading match's fields to the top level (kind, strong,
// matches, openUrl, label, source), which counts and the test log read.
function summarize(bySource, ids) {
  const rank = (id) => LEVELS.indexOf(levelOf(bySource[id]))
  const found = ids.filter(id => levelOf(bySource[id])).sort((a, b) => rank(a) - rank(b))
  const strongs = found.filter(id => bySource[id].strong && rank(id) === rank(found[0]))
  const lead = strongs[0] || found[0] || ids[0]
  const m = bySource[lead] || { kind: 'none', strong: false, matches: [] }
  return {
    kind: m.kind, strong: !!m.strong, query: m.query ?? null, label: m.label ?? null,
    matches: found.flatMap(id => bySource[id].matches),
    openUrl: m.openUrl ?? null, source: lead,
    found, strongs,
  }
}

// A new or reloaded version starts clean: fresh category map, no saved results
chrome.runtime.onInstalled.addListener(async () => {
  categoryMap = null
  mapFetchedAt = 0
  const all = await chrome.storage.local.get(null)
  await chrome.storage.local.remove(Object.keys(all).filter(k => k === MAP_KEY || k.startsWith('r_')))
  loadCategoryMap()
  // Before 1.8.1 the test log could pick up a checkout page's address
  if (all.testLog?.some(e => isPrivate(e.url))) chrome.storage.local.set({ testLog: all.testLog.filter(e => !isPrivate(e.url)) })
})

// --- mode, synced across the person's Chrome profiles ---
// on:     checks product pages, animates while looking, lights up on a match
// silent: checks product pages quietly; the result shows when the icon is clicked
// off:    does nothing at all
const MODES = ['on', 'silent', 'off']
let mode = 'on'
const modeReady = chrome.storage.sync.get({ mode: null, enabled: true, animate: true }).then(s => {
  // Older versions stored two checkboxes
  mode = MODES.includes(s.mode) ? s.mode : !s.enabled ? 'off' : !s.animate ? 'silent' : 'on'
}).catch(() => {})

// Off: the toolbar icon is grayed out
const ICONS = { 16: 'icons/icon-16.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' }
const ICONS_OFF = { 16: 'icons/icon-16-off.png', 48: 'icons/icon-48-off.png', 128: 'icons/icon-128-off.png' }
function syncIcon() {
  chrome.action.setIcon({ path: mode === 'off' ? ICONS_OFF : ICONS }).catch(() => {})
}
modeReady.then(syncIcon)

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'sync' || !changes.mode || !MODES.includes(changes.mode.newValue)) return
  mode = changes.mode.newValue
  syncMenus()
  syncIcon()
  // Redraw every tab for the new mode
  const tabs = await chrome.tabs.query({}).catch(() => [])
  for (const t of tabs) {
    const result = (await chrome.storage.session.get('tab_' + t.id))['tab_' + t.id]
    if (mode === 'off') clearTab(t.id)
    else if (result) showResult(t.id, result)
    else if (mode === 'silent') {
      stopDots(t.id) // a lookup under way carries on without them
      setBadge(t.id, { title: 'Worker Owned Alternatives' })
    }
  }
})

// Right-click menu on the toolbar icon: reachable even when a click opens a match
const MODE_TITLES = { on: 'On: show when found', silent: 'Silent: show when clicked', off: 'Off' }
const sourceTitle = (src) => 'Search ' + src.adj + ' shops' + (src.soon ? ' (coming soon)' : '')
function syncMenus() {
  for (const m of MODES) chrome.contextMenus.update('mode-' + m, { checked: mode === m }, () => void chrome.runtime.lastError)
  for (const id of SOURCE_IDS) chrome.contextMenus.update('source-' + id, { checked: sources.includes(id) }, () => void chrome.runtime.lastError)
}
chrome.runtime.onInstalled.addListener(async () => {
  await modeReady
  await sourcesReady
  chrome.contextMenus.removeAll(() => {
    for (const m of MODES) chrome.contextMenus.create({ id: 'mode-' + m, title: MODE_TITLES[m], type: 'radio', checked: mode === m, contexts: ['action'] })
    chrome.contextMenus.create({ id: 'sep', type: 'separator', contexts: ['action'] })
    for (const id of SOURCE_IDS) chrome.contextMenus.create({ id: 'source-' + id, title: sourceTitle(SOURCES[id]), type: 'checkbox', checked: sources.includes(id), contexts: ['action'] })
  })
})
chrome.contextMenus.onClicked.addListener((info) => {
  const item = String(info.menuItemId)
  const m = item.replace(/^mode-/, '')
  if (MODES.includes(m)) return void chrome.storage.sync.set({ mode: m })
  const id = item.replace(/^source-/, '')
  if (!SOURCE_IDS.includes(id)) return
  const next = Object.fromEntries(SOURCE_IDS.map(k => [k, k === id ? !!info.checked : sources.includes(k)]))
  // At least one kind stays on: unchecking the last one is undone
  if (!SOURCE_IDS.some(k => next[k])) return syncMenus()
  chrome.storage.sync.set({ sources: next })
})

// --- kinds of shop to search, synced like the mode ---
let sources = ['worker']
const sourcesReady = chrome.storage.sync.get({ sources: DEFAULT_SOURCES }).then(s => {
  sources = chosenSources(s.sources)
}).catch(() => {})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !changes.sources) return
  sources = chosenSources(changes.sources.newValue)
  syncMenus()
  recheckTabs()
})

// The kinds changed (right-click menu, popup, another computer): the page in
// front is checked again now, the others when the person goes back to them
const stale = new Set()
async function recheckTabs() {
  for (const t of await chrome.tabs.query({}).catch(() => [])) {
    if (t.active) recheck(t.id)
    else stale.add(t.id)
  }
}
function recheck(tabId) {
  stale.delete(tabId)
  chrome.tabs.sendMessage(tabId, { action: 'woCheckNow' }).catch(() => {})
}
chrome.tabs.onActivated.addListener(({ tabId }) => { if (stale.has(tabId)) recheck(tabId) })

// --- per-tab state ---

// Goes up whenever a tab moves on or starts a new lookup, so an older lookup
// that finishes late can tell and stay quiet
const turns = new Map()
const newTurn = (tabId) => { const n = (turns.get(tabId) || 0) + 1; turns.set(tabId, n); return n }
const shown = new Set() // tabs with a result on the badge now
const counted = new Set() // tabs whose page has been counted
const marks = new Map() // tab -> when its dots and result appeared (self-check)

const dotTimers = new Map()
function stopDots(tabId) {
  clearInterval(dotTimers.get(tabId))
  dotTimers.delete(tabId)
}

function mark(tabId, what) {
  const m = marks.get(tabId) || {}
  m[what] ||= Date.now()
  marks.set(tabId, m)
}

// While searching: dots cycle on a gray badge so people know it's looking.
// Starts as soon as a product-looking address opens (see onUpdated), or when
// the page turns out to be a product; showResult or clearTab replaces it.
const SEARCHING = '#6B7280'
function searching(tabId) {
  if (mode !== 'on' || dotTimers.has(tabId)) return
  const frames = ['·', '··', '···']
  let n = 0
  mark(tabId, 'dots')
  chrome.action.setBadgeBackgroundColor({ tabId, color: SEARCHING }).catch(() => {})
  chrome.action.setBadgeText({ tabId, text: frames[0] }).catch(() => {})
  chrome.action.setTitle({ tabId, title: 'Looking for this at worker-owned shops…' }).catch(() => {})
  const timer = setInterval(() => {
    n++
    // Give up after 20s (network trouble, or a page that never loads)
    if (n > 60) {
      stopDots(tabId)
      return setBadge(tabId, { title: 'Worker Owned Alternatives' })
    }
    chrome.action.setBadgeText({ tabId, text: frames[n % frames.length] }).catch(() => stopDots(tabId))
  }, 330)
  dotTimers.set(tabId, timer)
}

const kindsText = (ids) => ids.map(id => SOURCES[id].adj).join(' and ')

// clearTab and showResult make all their calls in one go, without waiting in
// between, so two of them can't end up mixed together on one badge
function clearTab(tabId) {
  stopDots(tabId)
  newTurn(tabId)
  shown.delete(tabId)
  counted.delete(tabId)
  marks.delete(tabId)
  chrome.storage.session.remove(['tab_' + tabId, 'listed_' + tabId])
  setBadge(tabId, { title: 'Worker Owned Alternatives' })
}

function setBadge(tabId, { text = '', color, title }) {
  if (color) chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {})
  chrome.action.setBadgeText({ tabId, text }).catch(() => {})
  chrome.action.setTitle({ tabId, title }).catch(() => {})
}

function showResult(tabId, result) {
  if (!result.bySource) return clearTab(tabId) // saved by an older version
  stopDots(tabId)
  shown.add(tabId)
  mark(tabId, 'result')
  chrome.storage.session.set({ ['tab_' + tabId]: result })
  if (mode === 'silent') {
    // No badge; clicking the icon opens the popup with the result
    return setBadge(tabId, { title: result.matches.length ? `Click to see ${kindsText(result.found)} options` : 'Worker Owned Alternatives' })
  }
  setBadge(tabId, badgeFor(result))
}

// What the badge shows for a result in On mode
function badgeFor(result) {
  if (result.strongs.length) {
    // The shape of each kind with the closest match, in that match's color
    const lead = result.bySource[result.strongs[0]]
    return {
      text: result.strongs.map(id => SOURCES[id].shape).join(''),
      color: LEVEL_COLOR[levelOf(lead)],
      title: `${lead.kind === 'item' ? 'Found' : 'Similar items'} at ${kindsText(result.strongs)} shops`,
    }
  }
  if (result.matches.length) return { text: SMALL_SHAPE[result.found[0]], color: LEVEL_COLOR.loose, title: `Possible matches at ${kindsText(result.found)} shops` }
  return { text: '', title: 'Worker Owned Alternatives' }
}

async function handleProduct(tabId, product, pageUrl) {
  const turn = newTurn(tabId)
  const movedOn = () => turns.get(tabId) !== turn
  await modeReady
  if (movedOn()) return
  if (mode === 'off') return clearTab(tabId)
  const [map] = await Promise.all([loadCategoryMap(), sourcesReady])
  if (movedOn()) return
  // A store's own site: no point suggesting it. Purpose-owned stores are
  // skipped only by the purpose-owned search (worker-owned may still find one).
  let ids = sources
  if (isSkipped(product.site, map)) ids = ids.filter(id => id !== 'worker')
  if (ids.includes('purpose') && isSkipped(product.site, { skipDomains: map.purposeSkipDomains })) ids = ids.filter(id => id !== 'purpose')
  if (!ids.length || (ids.length === 1 && SOURCES[ids[0]].soon)) {
    report(tabId, { outcome: 'skipped', title: product.title }, pageUrl)
    clearTab(tabId)
    // So the popup can say why there's nothing here
    if (!ids.length) chrome.storage.session.set({ ['listed_' + tabId]: true })
    return
  }
  chrome.storage.session.remove('listed_' + tabId)

  const started = Date.now()
  const tried = [] // every search this lookup made (test log)
  let failed = 0
  // The details are part of the key: a page read early, or one that changes
  // products without reloading, can carry another product's number
  const saveKey = [product.key, product.title, product.brand, product.who || '', ...(product.categories || [])].join('|')
  let result = await getCachedResult(saveKey, ids, map)
  if (movedOn()) return
  const cached = !!result
  if (!result) {
    // Reading more of the same page: keep the answer that's already up
    if (!shown.has(tabId)) searching(tabId)
    const bySource = {}
    const sumUp = () => ({
      ...summarize(bySource, ids),
      bySource: { ...bySource }, sources: ids,
      pending: ids.filter(id => !bySource[id]), // still being searched
      product: { title: product.title, site: product.site },
      section: ids.includes('worker') ? findSection(product.categories, map) : null,
      timestamp: Date.now(),
      mapVersion: map.version,
    })
    try {
      await Promise.all(ids.map(async id => {
        const src = SOURCES[id]
        // Local: a placeholder for now, never finds anything
        if (src.soon || !src.site) return void (bySource[id] = { kind: 'none', strong: false, matches: [], soon: !!src.soon })
        const m = await findMatches(product, map.swapTypes || [], q => { tried.push(id + ': ' + q); return search(src, q).then(rs => withoutBlocked(rs, map.blockStores), e => { failed++; throw e }) }, src)
        bySource[id] = { ...m, matches: m.matches.map(r => ({ ...r, source: id })) }
        // A match at one kind of shop shows right away; the other kind joins
        // it when its (maybe sleeping) site answers. Silent has no badge to light.
        const pending = ids.some(k => !bySource[k])
        if (!pending || movedOn()) return
        if (m.strong && mode === 'on') showResult(tabId, sumUp())
        // Not enough to light up yet, but an open popup can show it
        else if (m.matches.length && !shown.has(tabId)) chrome.storage.session.set({ ['tab_' + tabId]: sumUp() })
      }))
      if (failed && !ids.some(id => bySource[id].matches.length)) throw new Error('search failed')
    } catch (e) {
      if (movedOn()) return
      report(tabId, { outcome: 'error', title: product.title, error: String(e) }, pageUrl)
      return clearTab(tabId) // network trouble: stay quiet, try again on the next page
    }
    result = sumUp()
    // Some searches failed and no clear match: try again next time
    if (!failed || result.strong) chrome.storage.local.set({ [resultKey(saveKey, ids)]: result })
  }

  if (movedOn()) return // the tab went elsewhere while we searched
  if (mode === 'off') return clearTab(tabId) // switched off while we searched
  showResult(tabId, result)
  // A page read again as more of it loads counts once
  const again = !!product.again && (cached || counted.has(tabId))
  counted.add(tabId)
  if (again && cached) return
  if (!again) countCheck(result, mode)
  sendCounts()
  const top = result.matches[0]
  report(tabId, {
    outcome: result.strong ? (result.kind === 'item' ? 'green' : 'orange') : result.matches.length ? 'popup' : 'quiet',
    title: product.title, brand: product.brand, kind: result.kind,
    source: result.source, sources: result.sources, found: result.found,
    score: top?.score ?? null, match: top?.title ?? null, store: top?.store_name ?? null, open: result.openUrl ?? null,
    // Debugging detail
    swap: result.kind === 'swap' ? result.label : null,
    reader: product.source || null, price: product.price || null, categories: product.categories || [],
    ms: Date.now() - started, cached, again, searches: tried,
    candidates: (result.matches || []).slice(0, 3).map(m => ({ title: m.title, store: m.store_name, score: m.score ?? null })),
  }, pageUrl)
}

// Debug mode (chrome.storage.local debug = true): the content script logs
// each result to the page console, for scripts/test-extension-browser.mjs
function report(tabId, info, pageUrl) {
  chrome.tabs.sendMessage(tabId, { action: 'woResult', info }).catch(() => {})
  logResult(tabId, info, pageUrl)
}

// Unpacked installs also keep a log of every product page they decided on,
// shown on log/log.html, so testing on sites that block automation (Amazon)
// is just normal browsing followed by "Save log". Kept on this computer only.
let isDevInstall = null

// Addresses are saved without the part after "?" (ad, email and account
// codes), except what identifies the product, or a Google Shopping search.
const PRODUCT_PARAMS = ['variant', 'ean', 'pid', 'sku', 'skuId', 'productId']
function logUrl(raw) {
  let u
  try { u = new URL(raw) } catch { return '' }
  const shopping = /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/search' &&
    (u.searchParams.get('udm') === '28' || u.searchParams.get('tbm') === 'shop')
  const kept = new URLSearchParams()
  for (const k of shopping ? ['q', 'udm', 'tbm'] : PRODUCT_PARAMS) {
    if (u.searchParams.has(k)) kept.set(k, u.searchParams.get(k))
  }
  return u.origin + u.pathname + (kept.size ? '?' + kept : '')
}

async function logResult(tabId, info, pageUrl) {
  await modeReady
  if (mode === 'off') return // Off: nothing is logged, even a lookup already under way
  if (isDevInstall === null) {
    isDevInstall = await chrome.management.getSelf().then(i => i.installType === 'development').catch(() => false)
  }
  if (!isDevInstall) return
  // pageUrl: the page that was checked (the tab may have moved on since)
  const url = logUrl(pageUrl || (await chrome.tabs.get(tabId).catch(() => null))?.url)
  logQueue = logQueue.then(() => addToLog({ time: new Date().toISOString(), version: chrome.runtime.getManifest().version, url, mode, ...info })).catch(() => {})
}

// One at a time, so two entries arriving together can't erase each other
let logQueue = Promise.resolve()
async function addToLog(entry) {
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  testLog.push(entry)
  const kept = testLog.slice(-2000)
  await chrome.storage.local.set({ testLog: kept })
  // Hand the whole log to scripts/extension-log-server.mjs when it's running
  // on this computer, so it's written to a file with no clicking. Sending
  // everything each time means nothing is lost while the receiver is off.
  fetch('http://127.0.0.1:4789/log', { method: 'POST', body: JSON.stringify(kept) }).catch(() => {})
}

// Test copies: detect.js read the page again after it finished loading. Log
// whether the early reading held up and the badge shows what it should.
// (Test-only: delete with the test log before publishing.)
async function logSelfCheck(tabId, c, pageUrl) {
  const result = (await chrome.storage.session.get('tab_' + tabId))['tab_' + tabId]
  const last = c.sent[c.sent.length - 1]
  const problems = []
  if (!c.now && !last) problems.push(/not found|sorry/i.test(c.page) ? 'page missing' : 'product not read')
  else if (!c.now) problems.push('product gone after loading')
  else if (!last) problems.push('product read too late')
  else if (c.now.title !== last.title) problems.push('title changed after reading')
  else if (c.now.brand !== last.brand) problems.push('brand changed after reading')
  if (last && c.amazon && !result) problems.push('no result')
  if (result && mode === 'on') {
    const badge = await chrome.action.getBadgeText({ tabId }).catch(() => null)
    if (badge !== null && badge !== badgeFor(result).text) problems.push('badge wrong: "' + badge + '"')
  }
  // Every Amazon product page is logged, so there's a count of good ones too;
  // other sites only when something is off
  if (!c.amazon && !problems.length) return
  const m = marks.get(tabId) || {}
  const after = (t) => (t ? Math.max(0, t - c.opened) : null) // ms since the page opened
  logResult(tabId, {
    outcome: problems.length ? 'check-problem' : 'check-ok', problems,
    title: c.now?.title || last?.title || c.page, brand: c.now?.brand || null,
    readings: c.sent.map(s => ({ title: s.title, brand: s.brand, at: after(s.at) })),
    at: { dots: after(m.dots), result: after(m.result), parsed: after(c.parsedAt), loaded: after(c.loadedAt) },
    background: c.hidden, ...(c.layout && { layout: c.layout }),
  }, pageUrl)
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Unpacked installs log results to the page console (see detect.js)
  if (message.action === 'isDev') {
    chrome.management.getSelf().then(info => sendResponse(info.installType === 'development')).catch(() => sendResponse(false))
    return true
  }
  const tabId = sender.tab?.id
  if (message.action === 'popupShown') {
    // Test log: what a click on the icon brought up, and how fast. Only on
    // product pages, or while the icon is looking: nothing else is logged
    const key = 'tab_' + message.tabId
    return void Promise.all([chrome.storage.session.get(key), chrome.action.getBadgeText({ tabId: message.tabId })]).then(([s, badge]) => {
      if (s[key] || badge) logResult(message.tabId, { outcome: 'popup-opened', title: message.title, shows: message.shows, badge })
    }).catch(() => {})
  }
  if (message.action === 'countClick') return void modeReady.then(() => countClick(message.tabId, mode))
  if (message.action === 'logClick') {
    // Only on pages with a product: links clicked elsewhere aren't logged
    const key = 'tab_' + message.tabId
    chrome.storage.session.get(key).then(s => {
      if (s[key]) logResult(message.tabId, { outcome: 'clicked', via: message.via, title: message.title, open: message.url })
    })
    return
  }
  if (!tabId) return
  if (message.action === 'checkProduct') {
    lastCheck.set(tabId, { url: pageOf(sender.tab.url), at: Date.now() })
    handleProduct(tabId, message, sender.tab.url)
  }
  if (message.action === 'clearProduct') clearTab(tabId)
  if (message.action === 'selfCheck') logSelfCheck(tabId, message, sender.tab.url)
  if (message.action === 'noProduct') logResult(tabId, { outcome: 'no-product', title: message.title }, sender.tab.url)
})

// Wake the search server while a page is still loading, so a sleeping server
// (~3s to start) is ready by the time a product is read. Store listing and
// search pages count too: a product page usually comes next. Sends nothing
// about the page: just "warm=1", at most once every 90 seconds.
const PRODUCT_URL = /amazon\.[a-z.]+\/(.*\/)?(clp|gp\/aw\/d)\/|\/(dp|pdp|gp\/product|ip|p|pd|product|products|item|itm|listing)\/|\.product\.|[?&](udm=28|tbm=shop|skuId=)/i
const LISTING_URL = /\/(collections|category|categories|browse|shop|cp)\/|\/s\?(.*&)?k=|\/sch\//i
// Never looked at: the same lists as in detect.js
const PRIVATE_PATH = /\/(checkout|cart|basket|orders?|order-history|your-orders|your-account|account|myaccount|payments?|sign-?in|log-?in)(\/|\.|$)|\/gp\/(cart|buy|css)\//i
const PRIVATE_HOST = /^(checkout|pay|payments?|accounts?|login|signin)\./i
function isPrivate(url) {
  try { const u = new URL(url); return PRIVATE_HOST.test(u.hostname) || PRIVATE_PATH.test(u.pathname) } catch { return false }
}
// Addresses that look like products but never are
const NOT_STORES = /(^|\.)(instagram|substack|reddit|github|youtube|facebook|linkedin)\.com$/
function looksLike(pattern, url) {
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) && !NOT_STORES.test(u.hostname) && !isPrivate(url) && pattern.test(u.hostname + u.pathname + u.search)
  } catch { return false }
}

let lastWarm = 0
async function warmSearch(url) {
  if (!looksLike(PRODUCT_URL, url) && !looksLike(LISTING_URL, url)) return
  await Promise.all([modeReady, sourcesReady])
  if (mode === 'off' || Date.now() - lastWarm < 90000) return
  lastWarm = Date.now()
  if (sources.includes('worker')) fetch(`${API}?warm=1`).catch(() => {})
  if (sources.includes('purpose')) fetch(`${apiOf(SOURCES.purpose)}?warm=1`).catch(() => {})
}

// A product-looking address just opened: start the dots now, before the page
// has loaded. detect.js always follows up with a product or "nothing here".
async function searchingEarly(tabId, url) {
  if (!looksLike(PRODUCT_URL, url)) return
  const turn = turns.get(tabId)
  const [map] = await Promise.all([loadCategoryMap(), modeReady, sourcesReady])
  if (turns.get(tabId) !== turn) return // the page has already been read
  const site = new URL(url).hostname.replace(/^www\./, '')
  const searchable = sources.some(id => !SOURCES[id].soon &&
    !isSkipped(site, id === 'purpose' ? { skipDomains: map.purposeSkipDomains } : map))
  if (searchable) searching(tabId)
}

const pageOf = (url) => String(url || '').split('#')[0]
const pages = new Map() // tab -> address it's on, without the # part
const lastCheck = new Map() // tab -> { url, at } of the last product read there

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'loading') return
  // pendingUrl: where the tab is heading, before the store has even answered
  warmSearch(changeInfo.url || tab.pendingUrl || '')
  if (!changeInfo.url) return
  const url = pageOf(changeInfo.url)
  const same = pages.get(tabId) === url
  pages.set(tabId, url)
  // Reloaded, or only the # part changed: detect.js reads it again
  if (same) return void shown.delete(tabId)
  // The page can be read before this event arrives: don't wipe its result
  const check = lastCheck.get(tabId)
  if (check?.url === url && Date.now() - check.at < 1000) return
  clearTab(tabId)
  searchingEarly(tabId, changeInfo.url)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  stopDots(tabId)
  newTurn(tabId)
  shown.delete(tabId)
  for (const m of [counted, marks, pages, lastCheck, stale]) m.delete(tabId)
  chrome.storage.session.remove(['tab_' + tabId, 'listed_' + tabId])
})

// Old per-product results pile up in local storage; prune once a day
chrome.runtime.onStartup.addListener(async () => {
  modeReady.then(() => { if (mode !== 'off') sendCounts() })
  const all = await chrome.storage.local.get(null)
  const stale = Object.keys(all).filter(k => k.startsWith('r_') && Date.now() - all[k].timestamp > RESULT_TTL)
  if (stale.length) await chrome.storage.local.remove(stale)
})
