// Service worker: gets product info from the content script, looks for the
// same item (or the same kind of thing) on workerowned.info, and lights up
// the toolbar icon.
//
//   same item     -> badge blinks green; clicking the icon opens it directly
//   near match    -> (coffee, socks...) blinks orange; click opens search results
//   weaker match  -> badge lit; clicking opens the popup with alternatives
//   category only -> no badge; the popup offers the category page
//   nothing       -> no badge
//
// People choose which kinds of shop to search (worker owned, purpose owned,
// local; worker owned only by default). The badge shape says which kind has
// a match (✓ worker, ▲ purpose, ■ local); with several, it blinks through
// the shapes and a click opens the popup with each kind's results.

import { findMatches, withoutBlocked, SITE, SOURCES, SOURCE_IDS, DEFAULT_SOURCES, chosenSources } from '../lib/match.js'
import { countCheck, countClick, sendCounts } from '../lib/counts.js'

const API = `${SITE}/api/search`
const apiOf = (source) => `${source.site}/api/search`
const MAP_URL = `${SITE}/data/category-map.json`
const MAP_KEY = 'categoryMap'
const MAP_TTL = 60 * 60 * 1000
const RESULT_TTL = 24 * 60 * 60 * 1000

const GREEN = '#1E8E3E' // the same item
const ORANGE = '#E8710A' // the same kind of thing (coffee, socks...)
const AMBER = '#C77700' // similar items, popup only

// --- category map (swap table, skip list, Amazon categories) ---

let categoryMap = null
async function loadCategoryMap() {
  if (categoryMap) return categoryMap
  const cached = (await chrome.storage.local.get(MAP_KEY))[MAP_KEY]
  if (cached && Date.now() - cached.fetchedAt < MAP_TTL) return (categoryMap = cached.data)
  try {
    // no-cache: the site lets browsers keep /data/ files for a day; always
    // check with the site (a quick "not modified" when nothing changed)
    const resp = await fetch(MAP_URL, { cache: 'no-cache' })
    if (resp.ok) {
      categoryMap = await resp.json()
      await chrome.storage.local.set({ [MAP_KEY]: { data: categoryMap, fetchedAt: Date.now() } })
      return categoryMap
    }
  } catch { /* offline: fall through */ }
  if (cached) return (categoryMap = cached.data)
  const resp = await fetch(chrome.runtime.getURL('data/category-map.json'))
  return (categoryMap = await resp.json())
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

const searchCache = new Map()
async function search(source, q) {
  const ck = source.id + '|' + q
  if (searchCache.has(ck)) return searchCache.get(ck)
  const resp = await fetch(`${apiOf(source)}?q=${encodeURIComponent(q)}&limit=20`)
  if (!resp.ok) throw new Error('search ' + resp.status)
  const data = await resp.json()
  const results = (data.results || []).slice(0, 20)
  if (searchCache.size > 200) searchCache.clear()
  searchCache.set(ck, results)
  return results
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
//   found:  kinds with any match, in order
//   strongs: kinds with a strong match (these blink)
//   direct: one kind found, strongly: a click opens it without the popup
// and copies the leading match's fields to the top level (kind, strong,
// matches, openUrl, label, source), which counts and the test log read.
function summarize(bySource, ids) {
  const found = ids.filter(id => bySource[id]?.matches?.length)
  const strongs = found.filter(id => bySource[id].strong)
  const lead = strongs[0] || found[0] || ids[0]
  const m = bySource[lead] || { kind: 'none', strong: false, matches: [] }
  return {
    kind: m.kind, strong: !!m.strong, query: m.query ?? null, label: m.label ?? null,
    matches: found.flatMap(id => bySource[id].matches),
    openUrl: m.openUrl ?? null, source: lead,
    found, strongs, direct: found.length === 1 && strongs.length === 1,
  }
}

// A new or reloaded version starts clean: fresh category map, no saved results
chrome.runtime.onInstalled.addListener(async () => {
  categoryMap = null
  const all = await chrome.storage.local.get(null)
  await chrome.storage.local.remove(Object.keys(all).filter(k => k === MAP_KEY || k.startsWith('r_')))
})

// --- mode, synced across the person's Chrome profiles ---
// on:     checks product pages, animates while looking, blinks on a match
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
    if (result && mode !== 'off') showResult(t.id, result)
    else clearTab(t.id)
  }
})

// Right-click menu on the toolbar icon: reachable even when a click opens a match
const MODE_TITLES = { on: 'On: blink when found', silent: 'Silent: show when clicked', off: 'Off' }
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
})

// --- per-tab state ---

const blinkTimers = new Map()
function stopBlink(tabId) {
  const t = blinkTimers.get(tabId)
  if (t) clearInterval(t)
  blinkTimers.delete(tabId)
}

// While searching: dots cycle on a gray badge so people know it's looking.
// Only shown on product pages; showResult or clearTab replaces it.
const SEARCHING = '#6B7280'
function searching(tabId) {
  stopBlink(tabId)
  if (mode !== 'on') return
  const frames = ['·', '··', '···']
  let n = 0
  chrome.action.setBadgeBackgroundColor({ tabId, color: SEARCHING }).catch(() => {})
  chrome.action.setBadgeText({ tabId, text: frames[0] }).catch(() => {})
  chrome.action.setTitle({ tabId, title: 'Looking for this at worker-owned shops…' }).catch(() => {})
  const timer = setInterval(() => {
    n++
    chrome.action.setBadgeText({ tabId, text: frames[n % frames.length] }).catch(() => stopBlink(tabId))
    // Give up on the animation after 20s (network trouble)
    if (n > 60) stopBlink(tabId)
  }, 330)
  blinkTimers.set(tabId, timer)
}

// Found: the kind's shape blinks fully on and off for 10 seconds, then stays
// lit. Several kinds: shape, off, next shape, off... ending on the first.
// frames: [{ text, color }], one per kind found
function blink(tabId, frames) {
  stopBlink(tabId)
  if (mode !== 'on') return
  let n = 0
  const timer = setInterval(() => {
    n++
    const on = n % 2 === 0
    const f = frames[(n / 2) % frames.length] || frames[0]
    if (on) chrome.action.setBadgeBackgroundColor({ tabId, color: f.color }).catch(() => {})
    chrome.action.setBadgeText({ tabId, text: on ? f.text : '' }).catch(() => stopBlink(tabId))
    if (n >= 20 && on && f === frames[0]) stopBlink(tabId)
    if (n >= 40) stopBlink(tabId)
  }, 500)
  blinkTimers.set(tabId, timer)
}

// Same item green, near match orange
const colorFor = (m) => (m.kind === 'swap' || m.kind === 'near' ? ORANGE : GREEN)
// Weaker matches (popup only) get a smaller shape
const SMALL = { worker: '•', purpose: '▴', local: '▪' }
const kindsText = (ids) => ids.map(id => SOURCES[id].adj).join(' and ')

async function clearTab(tabId) {
  stopBlink(tabId)
  await chrome.storage.session.remove('tab_' + tabId)
  await chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
  await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' }).catch(() => {})
}

async function showResult(tabId, result) {
  if (!result.bySource) return clearTab(tabId) // saved by an older version
  await chrome.storage.session.set({ ['tab_' + tabId]: result })
  stopBlink(tabId)
  if (mode === 'silent') {
    // No badge; clicking the icon opens the popup with the result
    await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' }).catch(() => {})
    await chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
    await chrome.action.setTitle({ tabId, title: result.matches.length ? `Click to see ${kindsText(result.found)} options` : 'Worker Owned Alternatives' }).catch(() => {})
    return
  }
  const by = result.bySource
  if (result.strongs.length) {
    // One kind found: clicking the icon goes straight to the match.
    // Several: the popup shows each kind's results.
    await chrome.action.setPopup({ tabId, popup: result.direct ? '' : 'popup/popup.html' })
    const frames = result.strongs.map(id => ({ text: SOURCES[id].shape, color: colorFor(by[id]) }))
    await chrome.action.setBadgeText({ tabId, text: frames[0].text })
    await chrome.action.setBadgeBackgroundColor({ tabId, color: frames[0].color })
    const near = by[result.strongs[0]].kind === 'swap' || by[result.strongs[0]].kind === 'near'
    await chrome.action.setTitle({
      tabId,
      title: !result.direct ? `Found at ${kindsText(result.found)} shops`
        : near ? result.label : `Open this at a ${SOURCES[result.source].adj} shop`,
    })
    blink(tabId, frames)
  } else if (result.matches.length) {
    await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' })
    await chrome.action.setBadgeText({ tabId, text: SMALL[result.found[0]] })
    await chrome.action.setBadgeBackgroundColor({ tabId, color: AMBER })
    await chrome.action.setTitle({ tabId, title: `Similar items at ${kindsText(result.found)} shops` })
  } else {
    await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' })
    await chrome.action.setBadgeText({ tabId, text: '' })
    await chrome.action.setTitle({ tabId, title: 'Worker Owned Alternatives' })
  }
}

async function handleProduct(tabId, product, pageUrl) {
  await modeReady
  if (mode === 'off') return clearTab(tabId)
  const map = await loadCategoryMap()
  await sourcesReady
  // A store's own site: no point suggesting it. Purpose-owned stores are
  // skipped only by the purpose-owned search (worker-owned may still find one).
  let ids = sources
  if (isSkipped(product.site, map)) ids = ids.filter(id => id !== 'worker')
  if (ids.includes('purpose') && isSkipped(product.site, { skipDomains: map.purposeSkipDomains })) ids = ids.filter(id => id !== 'purpose')
  if (!ids.length || (ids.length === 1 && SOURCES[ids[0]].soon)) {
    report(tabId, { outcome: 'skipped', title: product.title }, pageUrl)
    return clearTab(tabId)
  }

  const started = Date.now()
  const tried = [] // every search this lookup made (test log)
  let result = await getCachedResult(product.key, ids, map)
  const cached = !!result
  if (!result) {
    searching(tabId)
    const bySource = {}
    try {
      await Promise.all(ids.map(async id => {
        const src = SOURCES[id]
        // Local: a placeholder for now, never finds anything
        if (src.soon || !src.site) return void (bySource[id] = { kind: 'none', strong: false, matches: [], soon: !!src.soon })
        const m = await findMatches(product, map.swapTypes || [], q => { tried.push(id + ': ' + q); return search(src, q).then(rs => withoutBlocked(rs, map.blockStores)) }, src)
        bySource[id] = { ...m, matches: m.matches.map(r => ({ ...r, source: id })) }
      }))
    } catch (e) {
      report(tabId, { outcome: 'error', title: product.title, error: String(e) }, pageUrl)
      return clearTab(tabId) // network trouble: stay quiet, try again on the next page
    }
    result = {
      ...summarize(bySource, ids),
      bySource, sources: ids,
      product: { title: product.title, site: product.site },
      section: ids.includes('worker') ? findSection(product.categories, map) : null,
      timestamp: Date.now(),
      mapVersion: map.version,
    }
    await chrome.storage.local.set({ [resultKey(product.key, ids)]: result })
  }

  // The tab may have moved on while we searched
  const current = await chrome.tabs.get(tabId).catch(() => null)
  if (!current) return
  if (mode === 'off') return clearTab(tabId) // switched off while we searched
  await showResult(tabId, result)
  countCheck(result, mode)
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
    ms: Date.now() - started, cached, searches: tried,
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
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  testLog.push({ time: new Date().toISOString(), version: chrome.runtime.getManifest().version, url, mode, ...info })
  const kept = testLog.slice(-2000)
  await chrome.storage.local.set({ testLog: kept })
  // Hand the whole log to scripts/extension-log-server.mjs when it's running
  // on this computer, so it's written to a file with no clicking. Sending
  // everything each time means nothing is lost while the receiver is off.
  fetch('http://127.0.0.1:4789/log', { method: 'POST', body: JSON.stringify(kept) }).catch(() => {})
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Unpacked installs log results to the page console (see detect.js)
  if (message.action === 'isDev') {
    chrome.management.getSelf().then(info => sendResponse(info.installType === 'development')).catch(() => sendResponse(false))
    return true
  }
  const tabId = sender.tab?.id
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
  if (message.action === 'checkProduct') handleProduct(tabId, message, sender.tab.url)
  if (message.action === 'clearProduct') clearTab(tabId)
  if (message.action === 'noProduct') logResult(tabId, { outcome: 'no-product', title: message.title }, sender.tab.url)
})

// Strong match: the popup is turned off for the tab, so a click lands here
chrome.action.onClicked.addListener(async (tab) => {
  const result = (await chrome.storage.session.get('tab_' + tab.id))['tab_' + tab.id]
  if (result?.openUrl && (result.direct ?? true)) {
    chrome.tabs.create({ url: result.openUrl, index: tab.index + 1 })
    modeReady.then(() => countClick(tab.id, mode))
    logResult(tab.id, { outcome: 'clicked', via: 'icon', title: result.product?.title || null, open: result.openUrl })
  }
})

// Wake the search server while a product page is still loading, so a
// sleeping server (~3s to start) is ready by the time the page is read. Sends
// nothing about the page: just "warm=1", at most once every 90 seconds.
const PRODUCT_URL = /\/(dp|gp\/product|ip|p|product|products|item|itm|listing)\/|[?&]udm=28/i
let lastWarm = 0
function warmSearch(url) {
  if (mode === 'off' || Date.now() - lastWarm < 90000) return
  try { if (!PRODUCT_URL.test(new URL(url).pathname + new URL(url).search)) return } catch { return }
  lastWarm = Date.now()
  if (sources.includes('worker')) fetch(`${API}?warm=1`).catch(() => {})
  if (sources.includes('purpose')) fetch(`${apiOf(SOURCES.purpose)}?warm=1`).catch(() => {})
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    clearTab(tabId)
    warmSearch(changeInfo.url)
  }
})

chrome.tabs.onRemoved.addListener((tabId) => {
  stopBlink(tabId)
  chrome.storage.session.remove('tab_' + tabId)
})

// Old per-product results pile up in local storage; prune once a day
chrome.runtime.onStartup.addListener(async () => {
  modeReady.then(() => { if (mode !== 'off') sendCounts() })
  const all = await chrome.storage.local.get(null)
  const stale = Object.keys(all).filter(k => k.startsWith('r_') && Date.now() - all[k].timestamp > RESULT_TTL)
  if (stale.length) await chrome.storage.local.remove(stale)
})
