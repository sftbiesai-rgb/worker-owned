// Loads the extension in a real Chromium window and visits product pages on
// big and small stores, recording what the extension decided on each one
// (green / orange / popup / quiet / no product found / skipped).
//
// Needs Playwright, installed without touching package.json:
//   npm i --no-save playwright@1.48.2 && npx playwright install chromium
// (1.48 is the last release that runs on macOS 12.)
//
//   node scripts/test-extension-browser.mjs [out.tsv] [--no-amazon]
//
// The browser profile is a fresh temporary one: not signed in anywhere.
// Pages load one at a time with a pause between them; if Amazon shows a
// captcha, the rest of the Amazon pages are skipped.

import { chromium } from 'playwright'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXT = join(root, 'extension')
const args = process.argv.slice(2)
const OUT = args.find(a => !a.startsWith('--')) || join(tmpdir(), 'extension-browser-test.tsv')
const NO_AMAZON = args.includes('--no-amazon')

const amazonBooks = {
  'Project Hail Mary': '0593135202', 'Atomic Habits': '0735211299', 'Where the Crawdads Sing': '0735219095',
  'The Midnight Library': '0525559477', 'Educated': '0399590501', 'Dune': '0441172717',
  'Braiding Sweetgrass': '1571313567', 'Lessons in Chemistry': '038554734X', 'Fourth Wing': '1649374046',
  'The Women': '1250178630',
}
const amazonItems = {
  'Lodge cast iron skillet': 'B00006JSUA', 'Instant Pot Duo': 'B00FLYWNYQ', 'Echo Dot': 'B09B8V1LZ3',
  'Catan': 'B00U26V4VQ', 'Wingspan': 'B07YQ641NQ', 'Crocs Classic Clog': 'B0014C0LSY',
}

let pages = [
  ...Object.entries(amazonBooks).map(([label, isbn]) => ({ label, site: 'amazon', url: `https://www.amazon.com/dp/${isbn}` })),
  ...Object.entries(amazonItems).map(([label, asin]) => ({ label, site: 'amazon', url: `https://www.amazon.com/dp/${asin}` })),
  { label: 'Project Hail Mary', site: 'bookshop', url: 'https://bookshop.org/book/9780593135204' },
  { label: 'Atomic Habits', site: 'bookshop', url: 'https://bookshop.org/book/9780735211292' },
  { label: 'Braiding Sweetgrass', site: 'powells', url: 'https://www.powells.com/book/-/9781571313560' },
  { label: 'Project Hail Mary', site: 'barnesandnoble', url: 'https://www.barnesandnoble.com/w/?ean=9780593135204' },
  { label: 'Catan', site: 'target', url: 'https://www.target.com/p/-/A-50490473' },
  { label: 'Ticket to Ride', site: 'walmart', url: 'https://www.walmart.com/ip/12172155' },
  { label: 'AirPods Pro 2', site: 'bestbuy', url: 'https://www.bestbuy.com/site/6447382.p?skuId=6447382' },
  // Controls
  { label: 'Bull Moose (in directory, should skip)', site: 'bullmoose', url: 'https://www.bullmoose.com/p/35044194/andy-weir-proyecto-hail-mary-project-hail-mary' },
  { label: 'Wikipedia (not a store)', site: 'wikipedia', url: 'https://en.wikipedia.org/wiki/Worker_cooperative' },
  { label: 'AP News (not a store)', site: 'apnews', url: 'https://apnews.com/' },
]

if (NO_AMAZON) pages = pages.filter(p => p.site !== 'amazon')

// Smaller stores on Shopify: take real product pages from their public product lists
const SHOPIFY = ['deathwishcoffee.com', 'www.allbirds.com', 'www.stanley1913.com', 'kotn.com', 'drinkolipop.com',
  'www.tentree.com', 'www.puravidabracelets.com', 'ridge.com', 'www.chubbiesshorts.com', 'www.taylorstitch.com',
  'www.huckberry.com', 'www.kettleandfire.com', 'www.verve.com', 'www.vervecoffee.com', 'www.partake.com']
for (const host of SHOPIFY) {
  try {
    const r = await fetch(`https://${host}/products.json?limit=4`, { headers: { accept: 'application/json' } })
    const { products = [] } = await r.json()
    for (const p of products.slice(0, 2)) pages.push({ label: p.title, site: host.replace(/^www\./, ''), url: `https://${host}/products/${p.handle}` })
  } catch { console.log(`(no product list from ${host})`) }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const profile = mkdtempSync(join(tmpdir(), 'wo-ext-'))
const context = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: 1280, height: 860 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
})
let sw = context.serviceWorkers().find(w => w.url().startsWith('chrome-extension://'))
if (!sw) sw = await context.waitForEvent('serviceworker', { predicate: w => w.url().startsWith('chrome-extension://') })
// Turn on debug logging from the extension's own popup page (the worker
// can be asked too early, before chrome.storage is ready)
const extId = new URL(sw.url()).host
const setup = await context.newPage()
await setup.goto(`chrome-extension://${extId}/popup/popup.html`)
await setup.evaluate(() => chrome.storage.local.set({ debug: true }))
await setup.close()

const page = context.pages()[0] || await context.newPage()
let messages = []
page.on('console', (m) => {
  const t = m.text()
  if (t.startsWith('[workerowned] ')) { try { messages.push(JSON.parse(t.slice(14))) } catch {} }
})

const rows = []
let amazonBlocked = false
console.log(`${pages.length} pages\n`)
for (const [i, p] of pages.entries()) {
  if (p.site === 'amazon' && amazonBlocked) { rows.push({ ...p, outcome: 'skipped-captcha' }); continue }
  messages = []
  let pageTitle = ''
  try {
    await page.goto(p.url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    // Wait for a decision: a result, or "no product" after a few seconds
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      if (messages.some(m => m.outcome !== 'no-product')) break
      if (messages.some(m => m.outcome === 'no-product') && Date.now() > deadline - 9000) break
      await sleep(500)
    }
    pageTitle = (await page.title()).slice(0, 80)
    if (p.site === 'amazon' && /captcha|robot check/i.test(await page.content().catch(() => ''))) {
      amazonBlocked = true
      rows.push({ ...p, outcome: 'captcha', pageTitle })
      console.log(`${i + 1}. ${p.site}: CAPTCHA, skipping the rest of Amazon`)
      continue
    }
  } catch (e) {
    rows.push({ ...p, outcome: 'load-failed', pageTitle: String(e.message).slice(0, 80) })
    console.log(`${i + 1}. ${p.site} ${p.label}: load failed`)
    // Let the tab settle so the next page isn't interrupted
    await page.goto('about:blank').catch(() => {})
    await sleep(3000)
    continue
  }
  const r = messages.find(m => m.outcome !== 'no-product') || messages[0] || { outcome: 'no-log' }
  rows.push({ ...p, ...r, pageTitle })
  console.log(`${i + 1}. [${r.outcome}] ${p.site}: ${p.label}${r.match ? `  ->  ${r.match} @${r.store}` : ''}`)
  await sleep(5000 + Math.random() * 5000)
}

await context.close()
const cols = ['outcome', 'site', 'label', 'title', 'score', 'match', 'store', 'open', 'pageTitle', 'url']
writeFileSync(OUT, [cols.join('\t'), ...rows.map(r => cols.map(c => String(r[c] ?? '').replace(/\s+/g, ' ')).join('\t'))].join('\n') + '\n')
const tally = {}
for (const r of rows) tally[r.outcome] = (tally[r.outcome] || 0) + 1
console.log('\n', tally, `\nreport: ${OUT}`)
