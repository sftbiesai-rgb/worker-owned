// Popup: opens on every click of the icon. Lists up to three matches (the
// same item cheapest first), with "More options" when there are others.

import { SITE, SOURCES, SOURCE_IDS, DEFAULT_SOURCES, chosenSources } from '../lib/match.js'

function showState(id) {
  document.querySelectorAll('.state').forEach(el => el.classList.remove('active'))
  document.getElementById(id).classList.add('active')
}

function el(tag, className, text) {
  const e = document.createElement(tag)
  if (className) e.className = className
  if (text != null) e.textContent = text
  return e
}

function formatPrice(p) {
  const n = Number(p)
  return Number.isFinite(n) && n > 0 ? '$' + n.toFixed(2).replace(/\.00$/, '') : ''
}

// Chrome keeps the menu hidden until everything in it has loaded, and photos
// can be slow while a store's page is still loading: add them once it's up
const menuShown = new Promise(done => {
  if (document.readyState === 'complete') done()
  else window.addEventListener('load', () => setTimeout(done), { once: true })
})

function card(m) {
  const card = el('a', 'product-card')
  card.href = m.url
  card.target = '_blank'
  if (m.image) {
    const img = el('img')
    menuShown.then(() => { img.src = m.image })
    img.alt = ''
    img.onerror = () => img.remove()
    card.appendChild(img)
  }
  const info = el('div', 'info')
  info.appendChild(el('div', 'store', m.store_name))
  info.appendChild(el('div', 'title', m.title))
  const meta = el('div', 'meta')
  const price = formatPrice(m.price)
  if (price) meta.appendChild(el('span', 'price', price))
  if (m.ownership_type) meta.appendChild(el('span', 'ownership', m.ownership_type))
  info.appendChild(meta)
  card.appendChild(info)
  if (m.source && SOURCES[m.source]) card.style.setProperty('--kind', SOURCES[m.source].color)
  return card
}

const siteName = (src) => new URL(src.site).hostname.replace(/^www\./, '')

function renderMatches(result) {
  showState('state-product')
  const groups = document.getElementById('product-groups')
  const cards = document.getElementById('product-cards')
  const cta = document.getElementById('product-cta')
  groups.replaceChildren()
  cards.replaceChildren()
  const by = result.bySource || { worker: result }
  const ids = result.sources || ['worker']
  const found = result.found || ['worker']
  const lead = by[result.source || found[0]] || result
  const adj = SOURCES[result.source || found[0]].adj

  // One kind searched: as before, one list and one button
  if (ids.length === 1) {
    const exact = lead.kind === 'item' && lead.strong
    const oneShop = new Set(lead.matches.map(m => m.store_name)).size === 1
    document.getElementById('product-headline').textContent =
      lead.kind === 'swap' || lead.kind === 'near' ? lead.label
        : exact ? oneShop ? `This item at a ${adj} shop` : `This item at ${adj} shops` : `Similar items at ${adj} shops`
    document.getElementById('product-subtitle').textContent =
      exact || lead.kind === 'swap' ? '' : "Not an exact match, but close. Checkout happens on the shop's own site."
    for (const m of lead.matches.slice(0, 3)) cards.appendChild(card({ ...m, source: null }))
    const src = SOURCES[ids[0]]
    cta.hidden = !lead.more
    cta.textContent = `More options on ${siteName(src)} →`
    cta.href = lead.openUrl || `${src.site}/?q=${encodeURIComponent(lead.query || '')}`
    return
  }

  // Several kinds: a group for each, in its color; a line for kinds with nothing
  cta.hidden = true
  document.getElementById('product-headline').textContent =
    `Found at ${found.map(id => SOURCES[id].adj).join(' and ')} shops`
  document.getElementById('product-subtitle').textContent = "Checkout happens on the shop's own site."
  for (const id of ids) {
    const src = SOURCES[id]
    const m = by[id]
    const group = el('div', 'kind-group')
    group.style.setProperty('--kind', src.color)
    const head = el('div', 'kind-head')
    head.appendChild(el('span', 'kind-shape', src.shape))
    head.appendChild(el('span', null, src.label + ' shops'))
    group.appendChild(head)
    if (src.soon) {
      group.appendChild(el('div', 'kind-empty', 'Coming soon'))
    } else if (!m?.matches?.length) {
      group.appendChild(el('div', 'kind-empty', `No ${src.adj} match for this one yet`))
    } else {
      if (m.kind === 'swap' || m.kind === 'near') group.appendChild(el('div', 'kind-note', m.label))
      const list = el('div', 'product-cards')
      for (const r of m.matches.slice(0, 3)) list.appendChild(card({ ...r, source: id }))
      group.appendChild(list)
      if (m.more) {
        const more = el('a', 'kind-more', `More options on ${siteName(src)} →`)
        more.href = m.openUrl || `${src.site}/?q=${encodeURIComponent(m.query || '')}`
        more.target = '_blank'
        group.appendChild(more)
      }
    }
    groups.appendChild(group)
  }
}

function renderCategory(result) {
  const s = result.section
  showState('state-category')
  document.getElementById('category-headline').textContent = `${s.label} from worker-owned shops`
  const container = document.getElementById('category-stores')
  container.replaceChildren()
  for (const store of s.stores) {
    const pill = el('a', 'store-pill')
    pill.href = `${SITE}/${s.slug}`
    pill.target = '_blank'
    pill.appendChild(el('span', null, store.name))
    container.appendChild(pill)
  }
  document.getElementById('category-cta').href = `${SITE}/${s.slug}`
}

async function getMode() {
  const s = await chrome.storage.sync.get({ mode: null, enabled: true, animate: true })
  return ['on', 'silent', 'off'].includes(s.mode) ? s.mode : !s.enabled ? 'off' : !s.animate ? 'silent' : 'on'
}

let pageTabId = null // the tab this popup is about
async function init() {
  const mode = await getMode()
  showMode(mode)
  if (mode === 'off') return showState('state-off')
  // Only local chosen: nothing to search yet
  const chosen = chosenSources((await chrome.storage.sync.get({ sources: DEFAULT_SOURCES })).sources)
  if (chosen.every(id => SOURCES[id].soon)) return showState('state-soon')
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  pageTabId = tab?.id ?? null
  const result = tab && (await chrome.storage.session.get('tab_' + tab.id))['tab_' + tab.id]

  if (!result) return checkNow(tab)
  render(result)
}

// No result for this tab yet (checking is off, or the page loaded before the
// extension): ask the page to check now, and show the answer when it lands
async function checkNow(tab) {
  if (!tab) return showIdle()
  const key = 'tab_' + tab.id
  const reply = await chrome.tabs.sendMessage(tab.id, { action: 'woCheckNow' }).catch(() => null)
  if (!reply?.found) return showIdle()
  const done = (result) => {
    clearTimeout(timer)
    chrome.storage.session.onChanged.removeListener(listen)
    render(result)
  }
  const listen = (changes) => { if (changes[key]?.newValue) done(changes[key].newValue) }
  chrome.storage.session.onChanged.addListener(listen)
  const timer = setTimeout(() => {
    chrome.storage.session.onChanged.removeListener(listen)
    showIdle()
  }, 15000)
  // It may already have landed (cached result)
  const now = (await chrome.storage.session.get(key))[key]
  if (now) done(now)
}

// Anonymous daily counts (see lib/counts.js)
function countClick(tabId) {
  chrome.runtime.sendMessage({ action: 'countClick', tabId }).catch(() => {})
}
const share = document.getElementById('share-counts')
chrome.storage.sync.get({ shareCounts: true }).then(s => { share.checked = s.shareCounts })
share.addEventListener('change', () => chrome.storage.sync.set({ shareCounts: share.checked }))
document.getElementById('state-product').addEventListener('click', (e) => {
  // Sent right away: the popup closes as the link opens
  if (e.target.closest('a') && pageTabId != null) countClick(pageTabId)
})

// Which kinds of shop to search: any of the three, at least one
async function showSources() {
  const saved = (await chrome.storage.sync.get({ sources: DEFAULT_SOURCES })).sources
  const on = chosenSources(saved)
  const box = document.getElementById('source-boxes')
  box.replaceChildren()
  for (const id of SOURCE_IDS) {
    const src = SOURCES[id]
    const label = el('label', 'source')
    label.style.setProperty('--kind', src.color)
    label.title = src.soon ? 'Local shops are coming soon' : `Look for this at ${src.adj} shops`
    const input = el('input')
    input.type = 'checkbox'
    input.checked = on.includes(id)
    // The last one checked can't be unchecked
    input.disabled = on.length === 1 && input.checked
    input.addEventListener('change', async () => {
      const next = Object.fromEntries(SOURCE_IDS.map(k => [k, k === id ? input.checked : on.includes(k)]))
      await chrome.storage.sync.set({ sources: next })
      showSources()
      // Check this page again with the new choice
      showState('state-loading')
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (tab) await chrome.storage.session.remove('tab_' + tab.id)
      init()
    })
    label.appendChild(input)
    label.appendChild(el('span', 'kind-shape', src.shape))
    label.appendChild(el('span', null, src.label + (src.soon ? ' (soon)' : '')))
    box.appendChild(label)
  }
}
showSources()

function showIdle() {
  showState('state-idle')
}

// Mode switch: On / Silent / Off (also on the icon's right-click menu)
let currentMode = 'on'
function showMode(mode) {
  currentMode = mode
  for (const b of document.querySelectorAll('.modes button')) b.setAttribute('aria-checked', String(b.dataset.mode === mode))
}
for (const b of document.querySelectorAll('.modes button')) {
  b.addEventListener('click', async () => {
    await chrome.storage.sync.set({ mode: b.dataset.mode })
    showState('state-loading')
    init()
  })
}

function render(result) {
  if (result.matches && result.matches.length) renderMatches(result)
  else if (result.section) renderCategory(result)
  else {
    // Search the first kind chosen that has a site (worker owned, usually)
    const src = SOURCES[(result.sources || ['worker']).find(id => SOURCES[id].site) || 'worker']
    const cta = document.getElementById('none-cta')
    cta.textContent = `Search ${siteName(src)}`
    const q = result.product?.title ? result.product.title.split(/[,(|]/)[0].trim().slice(0, 80) : ''
    cta.href = q ? `${src.site}/?q=${encodeURIComponent(q)}` : src.site + '/'
    showState('state-none')
  }
}

init()

// Unpacked (test) installs: link to the test log, where "Save log" downloads it
chrome.management.getSelf().then(info => {
  if (info.installType === 'development') document.getElementById('test-log').hidden = false
}).catch(() => {})

// Test log: which link in the popup was clicked (kept on this computer only)
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a[href^="http"]')
  if (!a) return
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const via = a.classList.contains('product-card') ? 'popup listing' : a.id === 'product-cta' ? 'popup see more' : 'popup link'
  chrome.runtime.sendMessage({ action: 'logClick', tabId: tab?.id, via, title: a.querySelector('.title')?.textContent || a.textContent.trim().slice(0, 100), url: a.href }).catch(() => {})
})
