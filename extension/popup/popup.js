// Popup: shown when there are similar items but no strong match, or nothing
// at all. (A strong match opens directly when the icon is clicked.)

const SITE = 'https://www.workerowned.info'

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

function renderMatches(result) {
  showState('state-product')
  const exact = result.kind === 'item' && result.strong
  document.getElementById('product-headline').textContent =
    result.kind === 'swap' || result.kind === 'near' ? result.label
      : exact ? 'This item at a worker-owned shop' : 'Similar items at worker-owned shops'
  document.getElementById('product-subtitle').textContent =
    exact || result.kind === 'swap' ? '' : "Not an exact match, but close. Checkout happens on the shop's own site."

  const container = document.getElementById('product-cards')
  container.replaceChildren()
  for (const m of result.matches.slice(0, 5)) {
    const card = el('a', 'product-card')
    card.href = m.url
    card.target = '_blank'
    if (m.image) {
      const img = el('img')
      img.src = m.image
      img.alt = ''
      img.onerror = () => img.remove()
      card.appendChild(img)
    }
    const info = el('div', 'info')
    info.appendChild(el('div', 'title', m.title))
    const meta = el('div', 'meta')
    const price = formatPrice(m.price)
    if (price) meta.appendChild(el('span', 'price', price))
    meta.appendChild(el('span', 'store', m.store_name))
    if (m.ownership_type) meta.appendChild(el('span', 'ownership', m.ownership_type))
    info.appendChild(meta)
    card.appendChild(info)
    container.appendChild(card)
  }
  document.getElementById('product-cta').href =
    result.openUrl || `${SITE}/?q=${encodeURIComponent(result.query || '')}`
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
    // In On mode a strong match opens right away, like clicking a lit icon
    if (result.strong && result.openUrl && currentMode === 'on') {
      countClick(tab.id)
      chrome.tabs.create({ url: result.openUrl, index: tab.index + 1 })
      return window.close()
    }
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
    if (result.product?.title) {
      const q = result.product.title.split(/[,(|]/)[0].trim().slice(0, 80)
      document.getElementById('none-cta').href = `${SITE}/?q=${encodeURIComponent(q)}`
    }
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
