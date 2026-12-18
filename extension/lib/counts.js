// Anonymous daily counts: how often the extension is used and whether it
// helps. Only totals leave the computer, once a day: product pages checked,
// same-item (green) and similar-item (orange) matches found, clicks on each,
// the mode, and which kinds of shop are searched (worker, purpose, local). No products, no addresses, no ID for the person.
// The "Share anonymous counts" switch in the popup turns it off.
// What people are told is on workerowned.info/privacy: keep the two in step.

import { SITE } from './match.js'

const COUNTS_URL = `${SITE}/api/extension-counts`
const KEY = 'dailyCounts' // { '2026-12-13': { mode, checked, green, ... } }
const KEEP_DAYS = 7 // unsent totals older than this are thrown away
const RETRY = 60 * 60 * 1000

// The person's own calendar day, so one evening isn't split in two
function dayOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Unpacked (test) copies never count or send anything
let realInstall = null
async function counting() {
  if (realInstall === null) {
    realInstall = await chrome.management.getSelf().then(i => i.installType !== 'development').catch(() => false)
  }
  if (!realInstall) return false
  return (await chrome.storage.sync.get({ shareCounts: true })).shareCounts
}

// One change at a time, so two tabs can't overwrite each other's numbers
let queue = Promise.resolve()
function inTurn(fn) {
  queue = queue.then(fn).catch(() => {})
  return queue
}

// Worker-owned matches keep the plain names (green, orange); purpose-owned
// ones are purposeGreen, purposeOrange
const colorName = (m, source) => {
  if (!m?.strong) return null
  const c = m.kind === 'item' ? 'green' : 'orange'
  return source === 'worker' ? c : source + c[0].toUpperCase() + c.slice(1)
}
// The match a click on the icon (or the popup) is counted for
const colorOf = (result) => colorName(result, result.source || 'worker')

async function add(fields, mode, sources) {
  const days = (await chrome.storage.local.get({ [KEY]: {} }))[KEY]
  const today = dayOf(new Date())
  const t = days[today] || (days[today] = {})
  for (const f of fields) t[f] = (t[f] || 0) + 1
  t.mode = mode
  if (sources) t.sources = sources
  await chrome.storage.local.set({ [KEY]: days })
}

export function countCheck(result, mode) {
  return inTurn(async () => {
    if (!await counting()) return
    const by = result.bySource || { worker: result }
    const colors = Object.keys(by).map(id => colorName(by[id], id)).filter(Boolean)
    await add(['checked', ...colors], mode, (result.sources || ['worker']).join('+'))
  })
}

// At most one click per page checked, so clicks can be compared with matches
export function countClick(tabId, mode) {
  return inTurn(async () => {
    if (!await counting()) return
    const key = 'tab_' + tabId
    const result = (await chrome.storage.session.get(key))[key]
    const color = result && colorOf(result)
    if (!color || result.clickCounted) return
    await chrome.storage.session.set({ [key]: { ...result, clickCounted: true } })
    await add([color + 'Clicks'], mode)
  })
}

// Sends finished days. Days that can't be sent wait for the next try.
let lastTry = 0
export function sendCounts() {
  if (Date.now() - lastTry < RETRY) return queue
  lastTry = Date.now()
  return inTurn(async () => {
    if (!await counting()) return
    const days = (await chrome.storage.local.get({ [KEY]: {} }))[KEY]
    const today = dayOf(new Date())
    const oldest = dayOf(new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000))
    for (const day of Object.keys(days).filter(d => d !== today)) {
      if (day >= oldest && day < today) {
        const resp = await fetch(COUNTS_URL, {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ day, ...days[day] }),
        }).catch(() => null)
        if (!resp || resp.status === 429 || resp.status >= 500) continue
      }
      delete days[day]
      await chrome.storage.local.set({ [KEY]: days })
    }
  })
}

// Switched off: throw away anything not sent yet
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.shareCounts?.newValue === false) inTurn(() => chrome.storage.local.remove(KEY))
})
