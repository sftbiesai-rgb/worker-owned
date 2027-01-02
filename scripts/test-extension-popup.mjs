// Clicks the real extension's icon in a headless Chrome, on made-up pages in
// Amazon's layout (nothing is loaded from Amazon): does the popup always come
// up, how fast, and does it agree with the icon? Both kinds of shops on.
//
//   node scripts/test-extension-popup.mjs [folder for screenshots]

import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import puppeteer from 'puppeteer-core'
import { useLocalSearch } from './lib/local-search.mjs'
import { LEVEL_COLOR } from '../extension/lib/match.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SHOTS = process.argv[2]
const wait = (ms) => new Promise(r => setTimeout(r, ms))
// slow: the page's own server takes this long; purpose: that site's search does
const CASES = [
  { title: 'Sony MDR7506 Professional Large Diaphragm Headphone', brand: 'Sony', level: 'same' },
  { title: 'YETI Rambler 14 oz Mug', brand: 'YETI' },
  { title: 'Starbucks Ground Coffee French Roast, 18 oz Bag', brand: 'Starbucks', level: 'similar' },
  { title: 'Bounty Quick-Size Paper Towels, White, 8 Family Rolls', brand: 'Bounty', level: 'loose' },
  { title: 'Speks Gump Loop Memory Gel Stress Ball – Moon Jelly', brand: 'Speks', level: null },
  { title: "Patagonia Women's Better Sweater Fleece Jacket", brand: 'Patagonia', level: 'same', early: true, slow: 1500 },
  { title: 'Lodge Cast Iron Grill Pan Square 10.5 Inch', brand: 'Lodge', level: 'same', early: true, purpose: 2500 },
]
const html = (t, b) => `<!doctype html><html><head><title>Amazon.com: ${t}</title></head><body>
  <a id="bylineInfo">Visit the ${b} Store</a><h1 id="title"><span id="productTitle"> ${t} </span></h1>
  <div id="corePrice_feature_div"><span class="a-offscreen">$20.00</span></div><input id="add-to-cart-button" type="submit" value="Add to Cart"></body></html>`
const hex = (c) => '#' + c.slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase()

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, pipe: true, enableExtensions: [resolve(root, 'extension')],
})
let bad = 0
try {
  const target = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().endsWith('service-worker.js'), { timeout: 15000 })
  const sw = await target.worker()
  await useLocalSearch(sw)
  await sw.evaluate(() => {
    globalThis.slowPurpose = 0
    const real = globalThis.fetch
    globalThis.fetch = async (u, o) => {
      // Keep the made-up pages out of a test log being collected on this computer
      if (String(u).includes('127.0.0.1')) return new Response()
      if (globalThis.slowPurpose && String(u).includes('purposeowned')) await new Promise(r => setTimeout(r, globalThis.slowPurpose))
      return real(u, o)
    }
    return chrome.storage.sync.set({ mode: 'on', sources: { worker: true, purpose: true, local: false }, shareCounts: false })
  })
  await wait(500)
  for (const [i, c] of CASES.entries()) {
    const url = `https://www.amazon.com/dp/B0POPUP${String(i).padStart(3, '0')}`
    await sw.evaluate(ms => { globalThis.slowPurpose = ms }, c.purpose || 0)
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', async r => {
      if (!r.isNavigationRequest()) return r.abort()
      await wait(c.slow || 0)
      r.respond({ contentType: 'text/html', body: html(c.title, c.brand) })
    })
    const going = page.goto(url)
    if (!c.early) { await going; await wait(3000) } else await wait(c.slow ? 300 : 700)
    const clicked = Date.now()
    const opened = browser.waitForTarget(t => t.url().endsWith('popup.html'), { timeout: 5000 }).catch(() => null)
    await sw.evaluate(() => chrome.action.openPopup())
    const popup = await (await opened)?.asPage()
    const problems = []
    if (!popup) problems.push('no popup')
    else {
      const look = () => popup.evaluate(() => {
        const s = document.querySelector('.state.active')
        const h = document.getElementById('product-headline')
        return { state: s?.id.replace('state-', ''), headline: h.textContent, color: h.style.color, text: s?.innerText || '' }
      })
      const first = await look()
      const firstAt = Date.now() - clicked
      if (c.early && first.state === 'idle') problems.push('gave up while the page was loading')
      let seen = first, at = null
      const said = []
      while (Date.now() - clicked < 7000) {
        seen = await look()
        const now = seen.state + (seen.text.includes('Still looking') ? '+still looking' : '')
        if (said[said.length - 1] !== now) said.push(now)
        if (at === null && seen.state !== 'loading') at = Date.now() - clicked
        if (seen.state !== 'loading' && !seen.text.includes('Still looking')) break
        await wait(50)
      }
      await wait(300)
      const icon = await sw.evaluate(async u => {
        const id = (await chrome.tabs.query({})).find(t => t.url === u).id
        return { text: await chrome.action.getBadgeText({ tabId: id }), color: await chrome.action.getBadgeBackgroundColor({ tabId: id }) }
      }, url)
      const rgb = seen.color.match(/\d+/g)?.map(Number)
      if (icon.text) {
        if (seen.state !== 'product') problems.push('icon lit, popup shows ' + seen.state)
        else if (hex(rgb) !== hex(icon.color)) problems.push(`icon ${hex(icon.color)}, popup ${hex(rgb)}`)
        if (c.level && hex(icon.color) !== LEVEL_COLOR[c.level].toUpperCase()) problems.push('wanted ' + c.level)
      } else if (c.level) problems.push('icon not lit')
      else if (seen.state === 'product') problems.push('popup has matches, icon is dark')
      if (SHOTS) await popup.screenshot({ path: `${SHOTS}/popup${i}.png`, fullPage: true })
      console.log(`${problems.length ? 'FAIL' : 'ok  '} [${icon.text || ' '}] up in ${firstAt}ms, answer in ${at}ms  ${said.join(' > ')}  "${seen.state === 'product' ? seen.headline : ''}"  ${c.title.slice(0, 45)}  ${problems.join('; ')}`)
    }
    if (problems.length) { bad++; if (!popup) console.log('FAIL', c.title, problems) }
    await popup?.close().catch(() => {})
    await going.catch(() => {})
    await page.close()
  }
} finally { await browser.close() }
console.log(bad ? `\n${bad} wrong` : '\nall as wanted')
process.exit(bad ? 1 : 0) // or a leftover handle keeps it running
