// Service worker: gets product info from the content script, looks for the
// same item (or the same kind of thing) on workerowned.info, and lights up
// the toolbar icon.
//
//   same item     -> badge blinks green; clicking the icon opens it directly
//   near match    -> (coffee, socks...) blinks orange; click opens search results
//   weaker match  -> badge lit; clicking opens the popup with alternatives
//   category only -> no badge; the popup offers the category page
//   nothing       -> no badge

import { findMatches, SITE } from '../lib/match.js'

const API = `${SITE}/api/search`
const MAP_URL = `${SITE}/data/category-map.json`
const MAP_KEY = 'categoryMap'
const MAP_TTL = 6 * 60 * 60 * 1000
const RESULT_TTL = 24 * 60 * 60 * 1000

const GREEN = '#1E8E3E' // the same item
const GREEN_DIM = '#B7DFC2'
const ORANGE = '#E8710A' // the same kind of thing (coffee, socks...)
const ORANGE_DIM = '#F9CFA6'
const AMBER = '#C77700' // similar items, popup only

// --- category map (swap table, skip list, Amazon categories) ---

let categoryMap = null
async function loadCategoryMap() {
  if (categoryMap) return categoryMap
  const cached = (await chrome.storage.local.get(MAP_KEY))[MAP_KEY]
  if (cached && Date.now() - cached.fetchedAt < MAP_TTL) return (categoryMap = cached.data)
  try {
    const resp = await fetch(MAP_URL)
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
async function search(q) {
  if (searchCache.has(q)) return searchCache.get(q)
  const resp = await fetch(`${API}?q=${encodeURIComponent(q)}&limit=20`)
  if (!resp.ok) throw new Error('search ' + resp.status)
  const data = await resp.json()
  const results = (data.results || []).slice(0, 20)
  if (searchCache.size > 200) searchCache.clear()
  searchCache.set(q, results)
  return results
}

async function getCachedResult(key) {
  const k = 'r_' + key
  const entry = (await chrome.storage.local.get(k))[k]
  if (entry && Date.now() - entry.timestamp < RESULT_TTL) return entry
  return null
}

// --- per-tab state ---

const blinkTimers = new Map()
function stopBlink(tabId) {
  const t = blinkTimers.get(tabId)
  if (t) clearInterval(t)
  blinkTimers.delete(tabId)
}

function blink(tabId, color, dim) {
  stopBlink(tabId)
  let on = true
  let n = 0
  const timer = setInterval(() => {
    on = !on
    n++
    chrome.action.setBadgeBackgroundColor({ tabId, color: on ? color : dim }).catch(() => stopBlink(tabId))
    if (n >= 9) {
      stopBlink(tabId)
      chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {})
    }
  }, 450)
  blinkTimers.set(tabId, timer)
}

async function clearTab(tabId) {
  stopBlink(tabId)
  await chrome.storage.session.remove('tab_' + tabId)
  await chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
  await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' }).catch(() => {})
}

async function showResult(tabId, result) {
  await chrome.storage.session.set({ ['tab_' + tabId]: result })
  stopBlink(tabId)
  if (result.strong) {
    // Clicking the icon goes straight to the match
    await chrome.action.setPopup({ tabId, popup: '' })
    await chrome.action.setBadgeText({ tabId, text: '✓' })
    // Green blink for the same item, orange for a near match like coffee
    const near = result.kind === 'swap' || result.kind === 'near'
    const [color, dim] = near ? [ORANGE, ORANGE_DIM] : [GREEN, GREEN_DIM]
    await chrome.action.setBadgeBackgroundColor({ tabId, color })
    await chrome.action.setTitle({ tabId, title: near ? result.label : 'Open this at a worker-owned shop' })
    blink(tabId, color, dim)
  } else if (result.matches.length) {
    await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' })
    await chrome.action.setBadgeText({ tabId, text: '•' })
    await chrome.action.setBadgeBackgroundColor({ tabId, color: AMBER })
    await chrome.action.setTitle({ tabId, title: 'Similar items at worker-owned shops' })
  } else {
    await chrome.action.setPopup({ tabId, popup: 'popup/popup.html' })
    await chrome.action.setBadgeText({ tabId, text: '' })
    await chrome.action.setTitle({ tabId, title: 'Worker Owned Alternatives' })
  }
}

async function handleProduct(tabId, product) {
  const map = await loadCategoryMap()
  if (isSkipped(product.site, map)) {
    report(tabId, { outcome: 'skipped', title: product.title })
    return clearTab(tabId)
  }

  let result = await getCachedResult(product.key)
  if (!result) {
    let m
    try {
      m = await findMatches(product, map.swapTypes || [], search)
    } catch (e) {
      report(tabId, { outcome: 'error', title: product.title, error: String(e) })
      return // network trouble: stay quiet, try again on the next page
    }
    result = {
      ...m,
      product: { title: product.title, site: product.site },
      section: findSection(product.categories, map),
      timestamp: Date.now(),
    }
    await chrome.storage.local.set({ ['r_' + product.key]: result })
  }

  // The tab may have moved on while we searched
  const current = await chrome.tabs.get(tabId).catch(() => null)
  if (!current) return
  await showResult(tabId, result)
  const top = result.matches[0]
  report(tabId, {
    outcome: result.strong ? (result.kind === 'item' ? 'green' : 'orange') : result.matches.length ? 'popup' : 'quiet',
    title: product.title, brand: product.brand, kind: result.kind,
    score: top?.score ?? null, match: top?.title ?? null, store: top?.store_name ?? null, open: result.openUrl ?? null,
  })
}

// Debug mode (chrome.storage.local debug = true): the content script logs
// each result to the page console, for scripts/test-extension-browser.mjs
function report(tabId, info) {
  chrome.tabs.sendMessage(tabId, { action: 'woResult', info }).catch(() => {})
  logResult(tabId, info)
}

// Unpacked installs also keep a log of every product page they decided on,
// shown on log/log.html, so testing on sites that block automation (Amazon)
// is just normal browsing followed by "Save log". Kept on this computer only.
let isDevInstall = null
async function logResult(tabId, info) {
  if (isDevInstall === null) {
    isDevInstall = await chrome.management.getSelf().then(i => i.installType === 'development').catch(() => false)
  }
  if (!isDevInstall) return
  const tab = await chrome.tabs.get(tabId).catch(() => null)
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  testLog.push({ time: new Date().toISOString(), url: tab?.url || '', ...info })
  const kept = testLog.slice(-500)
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
  if (!tabId) return
  if (message.action === 'checkProduct') handleProduct(tabId, message)
  if (message.action === 'clearProduct') clearTab(tabId)
  if (message.action === 'noProduct') logResult(tabId, { outcome: 'no-product', title: message.title })
})

// Strong match: the popup is turned off for the tab, so a click lands here
chrome.action.onClicked.addListener(async (tab) => {
  const result = (await chrome.storage.session.get('tab_' + tab.id))['tab_' + tab.id]
  if (result?.openUrl) chrome.tabs.create({ url: result.openUrl, index: tab.index + 1 })
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) clearTab(tabId)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  stopBlink(tabId)
  chrome.storage.session.remove('tab_' + tabId)
})

// Old per-product results pile up in local storage; prune once a day
chrome.runtime.onStartup.addListener(async () => {
  const all = await chrome.storage.local.get(null)
  const stale = Object.keys(all).filter(k => k.startsWith('r_') && Date.now() - all[k].timestamp > RESULT_TTL)
  if (stale.length) await chrome.storage.local.remove(stale)
})
