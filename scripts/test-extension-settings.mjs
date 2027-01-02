// Every setting of the real extension, in a headless Chrome on made-up store
// pages: worker owned, purpose owned, both, silent, off, switching between them
// on an open page, shops already on our list, and a search that fails. Reads the
// icon and the popup together: they must agree. About half a minute.
//
//   node scripts/test-extension-settings.mjs [folder of the extension]

import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import puppeteer from 'puppeteer-core'
import { useLocalSearch } from './lib/local-search.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXT = resolve(process.argv[2] || resolve(root, 'extension'))
const wait = (ms) => new Promise(r => setTimeout(r, ms))
const W = { worker: true, purpose: false, local: false }
const P = { worker: false, purpose: true, local: false }
const B = { worker: true, purpose: true, local: false }
const JACKET = ["Patagonia Women's Better Sweater Fleece Jacket", 'Patagonia'] // both kinds sell it
const PHONES = ['Sony MDR7506 Professional Large Diaphragm Headphone', 'Sony'] // worker owned
const MUG = ['YETI Rambler 14 oz Mug', 'YETI'] // same mug: purpose owned
const NONE = ['Speks Gump Loop Memory Gel Stress Ball – Moon Jelly', 'Speks']
const GREEN = '#1e8e3e'

const html = ([name, brand, extra]) => `<!doctype html><html><head><title>${name}</title>
  <script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name, brand: { name: brand }, offers: { price: '20' }, ...extra })}</script></head>
  <body><h1>${name}</h1><button>Add to cart</button></body></html>`
const soldOut = (name) => `<!doctype html><html><head><title>${name}</title><meta property="og:type" content="product">
  <meta property="og:title" content="${name}"></head><body><h1>${name}</h1><button>Notify me when available</button></body></html>`

async function start(mode, sources) {
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, pipe: true, enableExtensions: [EXT],
  })
  const sw = await (await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().endsWith('service-worker.js'), { timeout: 15000 })).worker()
  const set = (s) => sw.evaluate(s => chrome.storage.sync.set(s), s)
  await useLocalSearch(sw)
  await sw.evaluate(() => {
    const icon = chrome.action.setIcon.bind(chrome.action)
    chrome.action.setIcon = (a) => { globalThis.gray = /off/.test(a.path[16]); return icon(a) }
    globalThis.failures = 0
    const real = globalThis.fetch
    globalThis.fetch = (u, o) => String(u).includes('127.0.0.1') ? Promise.resolve(new Response()) // not in a test log being collected
      : String(u).includes('/api/search?q') && globalThis.failures-- > 0 ? Promise.reject(new TypeError('Failed to fetch')) : real(u, o)
  })
  await set({ mode, sources, shareCounts: false })
  await wait(600)
  let n = 0
  return {
    sw, set,
    async open(item, url = `https://shop.example/products/${++n}`) {
      const page = await browser.newPage()
      await page.setRequestInterception(true)
      const body = typeof item === 'string' ? item : html(item)
      page.on('request', r => (r.isNavigationRequest() ? r.respond({ contentType: 'text/html; charset=utf-8', body }) : r.abort()))
      await page.goto(url)
      return page
    },
    icon: (page) => sw.evaluate(async u => {
      const { id } = (await chrome.tabs.query({})).find(t => t.url === u)
      const c = await chrome.action.getBadgeBackgroundColor({ tabId: id })
      return { text: await chrome.action.getBadgeText({ tabId: id }), color: '#' + c.slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join(''), gray: !!globalThis.gray }
    }, page.url()),
    async popup(page) {
      await page.bringToFront()
      const shown = browser.waitForTarget(t => t.url().endsWith('popup.html'), { timeout: 5000 })
      await sw.evaluate(() => chrome.action.openPopup())
      return (await shown).asPage()
    },
    async end() { await Promise.race([browser.close(), wait(2000)]); browser.process()?.kill() },
  }
}
const read = (popup) => popup.evaluate(() => {
  const s = document.querySelector('.state.active')
  return { state: s.id.replace('state-', ''), text: s.innerText.replace(/\s+/g, ' '), color: document.getElementById('product-headline').style.color }
})

let bad = 0
function check(what, got, want) {
  const ok = Object.keys(want).every(k => (want[k] instanceof RegExp ? want[k].test(got[k]) : got[k] === want[k]))
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `\n       wanted ${JSON.stringify(want, (k, v) => (v instanceof RegExp ? String(v) : v))}\n       got    ${JSON.stringify(got)}`}`)
}
// Looks until it is as wanted, at most `ms`
async function until(what, look, want, ms = 6000) {
  const end = Date.now() + ms
  let got
  do {
    got = await look()
    if (Object.keys(want).every(k => (want[k] instanceof RegExp ? want[k].test(got[k]) : got[k] === want[k]))) break
    await wait(100)
  } while (Date.now() < end)
  check(what, got, want)
}

const GROUPS = [
  // Each setting on the same four items: what the icon shows, then the popup
  ...[
    ['worker', 'on', W, ['✓', '✓', '✓', '']], ['purpose', 'on', P, ['▲', '', '▲', '']], ['worker + purpose', 'on', B, ['✓▲', '✓', '▲', '']],
    ['silent', 'silent', B, ['', '', '', '']], ['off', 'off', B, ['', '', '', '']],
  ].map(([name, mode, sources, wants]) => async () => {
    const x = await start(mode, sources)
    for (const [i, item] of [JACKET, PHONES, MUG, NONE].entries()) {
      const what = `${name}: ${item[0].slice(0, 28)}`
      const page = await x.open(item)
      if (!wants[i]) await wait(2500)
      await until(`${what}: icon "${wants[i]}"`, () => x.icon(page), { text: wants[i], gray: mode === 'off' })
      const popup = await x.popup(page)
      const state = mode === 'off' ? 'off' : wants[i] || (mode === 'silent' && i < 3) ? 'product' : 'none'
      await until(`${what}: popup ${state}`, () => read(popup), { state })
      if (wants[i]) {
        const rgb = (await read(popup)).color.match(/\d+/g).map(n => (+n).toString(16).padStart(2, '0')).join('')
        check(`${what}: same color`, { color: '#' + rgb }, { color: (await x.icon(page)).color })
      }
      await popup.close().catch(() => {})
      await page.close()
    }
    await x.end()
  }),
  // Mode buttons in the popup, on an open page
  async () => {
    const x = await start('on', B)
    const page = await x.open(JACKET)
    await until('switching: starts lit', () => x.icon(page), { text: '✓▲', color: GREEN })
    for (const mode of ['silent', 'off', 'on', 'off', 'silent', 'on']) {
      const popup = await x.popup(page)
      await wait(300)
      await popup.click(`[data-mode=${mode}]`)
      await wait(900)
      await until(`switching to ${mode}: icon`, () => x.icon(page), { text: mode === 'on' ? '✓▲' : '', gray: mode === 'off' })
      await until(`switching to ${mode}: popup`, () => read(popup), { state: mode === 'off' ? 'off' : 'product' })
      await popup.close().catch(() => {})
      await wait(150)
    }
    await x.end()
  },
  // Kinds changed from the right-click menu: this page now, others when shown
  async () => {
    const x = await start('on', B)
    const other = await x.open(JACKET)
    const page = await x.open(JACKET)
    await until('kinds: both', () => x.icon(page), { text: '✓▲' })
    await until('kinds: both, other tab', () => x.icon(other), { text: '✓▲' })
    await page.bringToFront()
    for (const [name, sources, text] of [['worker only', W, '✓'], ['purpose only', P, '▲'], ['local only', { worker: false, purpose: false, local: true }, ''], ['worker again', W, '✓']]) {
      await x.set({ sources })
      await until(`kinds: ${name}, page in front`, () => x.icon(page), { text })
    }
    await other.bringToFront()
    await until('kinds: worker, other tab once shown', () => x.icon(other), { text: '✓' })
    await x.end()
  },
  // Shops already on our lists, books, sold out, and a search that fails
  async () => {
    const x = await start('on', P)
    let page = await x.open(['Rayu Rain Jacket', 'Cotopaxi'], 'https://www.cotopaxi.com/products/x')
    await wait(1200)
    let popup = await x.popup(page)
    await until('listed shop: popup says so right away', () => read(popup), { state: 'listed' }, 1500)
    await popup.close().catch(() => {})
    await x.set({ sources: W })
    page = await x.open(['Project Hail Mary', 'Ballantine Books', { '@type': ['Product', 'Book'], author: [{ '@type': 'Person', name: 'Andy Weir' }] }])
    await until('book with its publisher as the brand: green', () => x.icon(page), { text: '✓', color: GREEN })
    page = await x.open(soldOut('Mario Kart 8 Deluxe - Nintendo Switch'))
    await wait(4000)
    await until('sold-out item keeps its match', () => x.icon(page), { text: '✓', color: GREEN })
    await x.sw.evaluate(() => { globalThis.failures = 6 })
    page = await x.open(PHONES)
    await until('searches fail at first: still lights up', () => x.icon(page), { text: '✓', color: GREEN }, 8000)
    await x.end()
  },
]
// Three browsers at a time
const queue = [...GROUPS]
await Promise.all([0, 1, 2].map(async () => {
  for (let run; (run = queue.shift());) await run().catch(e => { bad++; console.log('FAIL', e) })
}))
console.log(bad ? `\n${bad} wrong` : '\nall as wanted')
process.exit(bad ? 1 : 0)
