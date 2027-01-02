// The real extension in a headless Chrome, on made-up pages in Amazon's layout
// (nothing is loaded from Amazon): is the page read, does the icon light up,
// and how long does it take? A throwaway profile, both kinds of shops on.
//
//   node scripts/test-extension-real.mjs

import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import puppeteer from 'puppeteer-core'
import { useLocalSearch } from './lib/local-search.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// [title, brand, badge wanted: ✓ (worker), ▲ (purpose) or both, whichever has the
// closest match; '' for nothing]
const ITEMS = [
  ["Patagonia Men's Nano Puff Jacket", 'Patagonia', '✓▲'],
  ['Sony MDR7506 Professional Large Diaphragm Headphone', 'Sony', '✓'],
  ['YETI Rambler 26 oz Bottle with Chug Cap', 'YETI', '✓▲'],
  ["Bombas Women's Gripper Slipper Socks", 'Bombas', '✓▲'],
  ['Shards of Earth (The Final Architecture Book 1)', 'Adrian Tchaikovsky', '✓'],
  ['Lodge Pre-Seasoned Cast Iron Skillet, 10.25 Inches', 'Lodge', '✓'],
  ['Starbucks Ground Coffee French Roast, 18 oz Bag', 'Starbucks', '✓▲'],
  ['Speks Gump Loop Memory Gel Stress Ball – Moon Jelly', 'Speks', ''],
  ['Amazon Echo Dot (5th gen), Vibrant sounding speaker, Charcoal', 'Amazon', ''],
]
const html = (t, b) => `<!doctype html><html><head><title>Amazon.com: ${t}</title></head><body>
  <a id="bylineInfo">Visit the ${b} Store</a><h1 id="title"><span id="productTitle"> ${t} </span></h1>
  <div id="corePrice_feature_div"><span class="a-offscreen">$20.00</span></div><input id="add-to-cart-button" type="submit" value="Add to Cart"></body></html>`

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, pipe: true, enableExtensions: [resolve(root, 'extension')],
})
let bad = 0
try {
  const target = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().endsWith('service-worker.js'), { timeout: 15000 })
  const sw = await target.worker()
  await useLocalSearch(sw)
  // Keep the made-up pages out of a test log being collected on this computer
  await sw.evaluate(() => { const real = globalThis.fetch; globalThis.fetch = (u, o) => (String(u).includes('127.0.0.1') ? Promise.resolve(new Response()) : real(u, o)) })
  await sw.evaluate(() => chrome.storage.sync.set({ mode: 'on', sources: { worker: true, purpose: true, local: false } }))
  await new Promise(r => setTimeout(r, 500))
  const badge = (url) => sw.evaluate(async (u) => {
    const tab = (await chrome.tabs.query({})).find(t => t.url === u)
    return tab ? chrome.action.getBadgeText({ tabId: tab.id }) : null
  }, url)
  // One at a time, so the times mean something
  for (const [i, [title, brand, want]] of ITEMS.entries()) {
    const url = `https://www.amazon.com/dp/B0TEST${String(i).padStart(4, '0')}`
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', r => (r.isNavigationRequest() ? r.respond({ contentType: 'text/html', body: html(title, brand) }) : r.abort()))
    const from = Date.now()
    await page.goto(url)
    let got = '', at = null, last = null
    // Done when the badge is as wanted, or has settled: the other kind of shop
    // can answer a few seconds later when its search was asleep
    while (Date.now() - from < 9000) {
      const b = await badge(url)
      const now = /[✓▲]/.test(b || '') ? b : b ? 'dots' : ''
      if (now !== last) { last = now; at = Date.now() }
      if (now !== 'dots' && Date.now() - at > (want && now === want ? 700 : want ? 5000 : 2500)) break
      await new Promise(r => setTimeout(r, 60))
    }
    got = last
    const ok = want ? got === want : got === ''
    if (!ok) bad++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${(got || '(nothing)').padEnd(9)} ${((at - from) / 1000).toFixed(1)}s  ${title.slice(0, 60)}${ok ? '' : `  (wanted ${want || 'nothing'})`}`)
    await page.close()
  }
} finally { await browser.close() }
console.log(bad ? `\n${bad} wrong` : '\nall as wanted')
process.exit(bad ? 1 : 0) // or a leftover handle keeps it running
