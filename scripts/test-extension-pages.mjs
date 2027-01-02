// Two checks of things that once went wrong, both against the files in extension/:
//  1. which pages the reader (content/detect.js) takes for a product: made-up
//     pages at made-up addresses, in a headless Chrome, nothing loaded from
//     the real sites
//  2. titles that once got a wrong suggestion, against the search
//
//   node scripts/test-extension-pages.mjs

import { readFileSync } from 'fs'
import './lib/local-search.mjs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import puppeteer from 'puppeteer-core'
import { findMatches, withoutBlocked } from '../extension/lib/match.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { swapTypes, blockStores } = JSON.parse(readFileSync(resolve(root, 'public/data/category-map.json'), 'utf-8'))
const API = process.env.WO_API || 'https://www.workerowned.info/api/search'
let bad = 0
const check = (ok, name, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got ${got})`}`) }

// --- 1. pages ---
const ld = (o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o })}</script>`
const og = (title) => `<meta property="og:type" content="product"><meta property="og:title" content="${title}">`
const product = (name, more = {}) => ld({ '@type': 'Product', name, ...more })
const offers = { '@type': 'Offer', price: '40' }
const ADD = '<button>Add to bag</button>'
const crumbs = ld({ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', name: 'Bedding' }] })
const plain = (title, h1) => `<title>${title}</title>${crumbs}<h1>${h1}</h1>` + ADD
// Product data that turns up well after the page has loaded
const late = (name, ms) => `<title>${name}</title><script>setTimeout(() => { const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify({ '@type': 'Product', name: '${name}', offers: { price: 40 } }); document.head.append(s) }, ${ms})</script>`
// [name, address, page, read as a product? (or the name it should read), wait]
const SITES = [
  ['clothes: product page', 'https://shop.test/us/en/p/women/tops/plush-tee/1', og('Plush Tee') + ADD, true],
  ['clothes: category page', 'https://shop.test/us/en/c/women/tops/cat10049', og("Women's Tops, Shirts, and Tees") + ADD, false],
  ['clothes: search page', 'https://shop.test/us/en/s/jeans+women', og("Women's Clothing") + ADD, false],
  ['clothes: return policy', 'https://shop.test/us/en/content/help/return-policy', og('Return Policy') + ADD, false],
  ['collection page', 'https://shop.test/collections/necklaces', og('Necklaces') + ADD, false],
  ['product inside a collection', 'https://shop.test/collections/necklaces/products/gold-necklace', og('Gold Necklace') + ADD, true],
  ['priced product at a category-like address', 'https://shop.test/c/mug', product('Stoneware Mug', { offers }), true],
  ['home page', 'https://shop.test/', og('Everything Store') + ADD, false],
  ['product with a price', 'https://shop.test/products/mug', product('Stoneware Mug', { offers }), true],
  ['checkout', 'https://shop.test/us/en/checkout', og('Mug') + ADD, false],
  ['holiday rental', 'https://www.airbnb.com/rooms/1', product('Log Cabin', { offers }), false],
  ['house for sale', 'https://www.redfin.com/MA/home/1', product('1 Main St', { offers }), false],
  ['medical office, by address', 'https://www.testplasticsurgery.com/procedures/x', product('A Procedure', { brand: 'Dr. Test' }), false],
  ['medical office, by type', 'https://www.drtest.test/gallery/x', product('A Procedure', { brand: 'Dr. Test' }) + ld({ '@type': 'Physician', name: 'Dr. Test' }), false],
  ["a doctor's skincare shop", 'https://drtest.test/products/serum', product('Redness Serum', { offers }) + ld({ '@type': 'MedicalBusiness', name: 'Dr. Test' }) + ADD, true],
  // Seen on real stores, Dec 30 2026
  ['no product data (Wayfair)', 'https://shop.test/decor/pdp/eddie-bauer-blanket-erb1.html', plain('Eddie Bauer Plush Fleece Blanket & Reviews | Shop', 'Eddie Bauer Plush Fleece Blanket'), 'Eddie Bauer Plush Fleece Blanket', 5000],
  ['no product data (Newegg)', 'https://shop.test/logitech-960/p/N82E168', plain('Logitech Brio 300 Webcam - Shop', 'Logitech Brio 300 Webcam'), 'Logitech Brio 300 Webcam', 5000],
  ['no product data: a list (Newegg)', 'https://shop.test/p/pl?N=100', plain('Gaming Laptops - Shop', 'Gaming Laptops'), false, 5000],
  ['no product data: a search', 'https://shop.test/p/all?q=web+cam', plain('Web cam - Shop', 'Web cam'), false, 5000],
  ['no product data: a category', 'https://shop.test/c/laptops', plain('Gaming Laptops - Shop', 'Gaming Laptops'), false, 5000],
  ['no product data, nothing to buy', 'https://news.test/p/my-long-essay', '<title>My Long Essay</title><h1>My Long Essay</h1>', false, 5000],
  ['related products listed too (Zappos)', 'https://shop.test/p/womens-clifton-11/product/1', product('Clifton 10', { url: 'https://shop.test/p/womens-clifton-10/product/2', offers }) + product('Clifton 11 GTX', { offers: { ...offers, url: '/p/clifton-11-gtx/product/3' } }) + product('Clifton 11', { offers: { ...offers, url: 'https://shop.test/p/womens-clifton-11/product/1?ref=x' } }), 'Clifton 11'],
  ['brand only in a link (Target)', 'https://shop.test/p/owala-20oz-travel-mug/-/A-1', og('20oz Travel Mug') + ADD + '<a data-test="shopAllBrandLink" href="/b/owala">Shop all Owala</a>', '20oz Travel Mug [Owala]'],
  ["a book's link is its publisher (Target)", 'https://shop.test/p/magic-tree-house/-/A-2', og('Magic Tree House (Paperback)') + ADD + '<a data-test="shopAllBrandLink" href="/b/rh">Shop all Random House</a>', 'Magic Tree House (Paperback) []'],
  ['a list of products', 'https://shop.test/p/shoes', product('Clifton 10', { url: '/p/a', offers }) + product('Clifton 11', { url: '/p/b', offers }), false],
  ['product added late (Williams Sonoma)', 'https://shop.test/products/staub-cocotte/', late('Staub Round Dutch Oven', 6000), 'Staub Round Dutch Oven', 8500],
]
const detect = readFileSync(resolve(root, 'extension/content/detect.js'), 'utf-8')
const stub = `window.__sent = []; window.chrome = { runtime: { id: 'test', getManifest: () => ({}), onMessage: { addListener() {} },
  sendMessage: async (m) => { window.__sent.push(m); return {} } },
  storage: { sync: { get: (d, cb) => { const v = { mode: 'on' }; if (cb) cb(v); return Promise.resolve(v) } }, local: { get: (d, cb) => { if (cb) cb({}); return Promise.resolve({}) } }, onChanged: { addListener() {} } } };`
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' })
try {
  // Five pages at a time
  const queue = SITES.map((s, i) => [i, s]).sort((a, b) => (b[1][4] || 0) - (a[1][4] || 0)), got = []
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let next; (next = queue.shift());) {
      const [i, [, url, html, want, wait = 3500]] = next
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      await page.setRequestInterception(true)
      page.on('request', r => (r.isNavigationRequest() ? r.respond({ contentType: 'text/html', body: `<!doctype html><html><head>${html}</head><body></body></html>` }) : r.abort()))
      await page.goto(url)
      await page.evaluate(stub + detect)
      await new Promise(r => setTimeout(r, wait)) // the reader settles after 2.5s
      const sent = await page.evaluate(() => window.__sent)
      const last = sent.findLast(m => m.action === 'checkProduct')
      got[i] = { read: last ? last.title + (/\]$/.test(want) ? ` [${last.brand || ''}]` : '') : false, said: sent.length > 0, errors }
      await page.close()
    }
  }))
  SITES.forEach(([name, , , want], i) => check(got[i].said && !got[i].errors.length && (typeof want === 'string' ? got[i].read === want : !!got[i].read === want), `${want ? 'read   ' : 'skipped'} ${name}`, JSON.stringify(got[i])))
} finally { await browser.close() }

// --- 2. titles ---
const TOPS = ["Women's", 'Tops + Tees']
// [title, brand, categories, what's wrong with a result (none may match), best outcome allowed]
const TITLES = [
  ['Speks Gump Loop Memory Gel Stress Ball – Moon Jelly', 'Speks', [], /jam|jelly|preserves/i],
  ['Beetles Jelly Gel Nail Polish Set, 20 Colors Nude Pink Gel Nail Kit', '', [], /jam|jelly|preserves/i],
  ['OFFLINE By Aerie Coffee Run Trouser', 'OFFLINE', [], /coffee|roast/i],
  ['BDG Off-Duty Ribbed Scoop Neck Cami', 'BDG', TOPS, /t-shirt/i],
  ['Aelfric Eden Studded Zip Up Hoodie', 'Aelfric Eden', TOPS, /t-shirt/i],
  ['Superchill Cotton Lace Trim Tank Top', 'Aerie', [], /\b(girls|boys|kids|toddler)\b/i],
  ['Children of Time', 'Adrian Tchaikovsky', [], /grief/i],
  ['LED Vanity Lights For Mirror, Vanity Lights Stick on with 10 Dimmable Bulbs', 'Bairth', [], /novel/i],
  ['Gold Makup Mirror with Lights, 10X Magnifying Lighted Vanity Mirror, 8 Inches 360 Swivel Two-Sided Tabletop Mirror', 'AMZTOLIFE', [], /novel/i],
  ['Chocolate Brown Suede Chelsea Boots for Women', 'DREAM PAIRS', [], /chocolate|cocoa/i],
  ['Tea Length Bridesmaid Dress, Navy', 'GRACE KARIN', [], /\btea\b/i],
  ['Coffee Scrub for Cellulite, Arabica Body Scrub, 10 oz', 'Brooklyn Botany', [], /roast|coffee, /i],
  ['Beer Can Cooler Sleeves, 12 Pack', 'TahoeBay', [], /ipa|ale/i],
  ['Honey Blonde Clip-In Hair Extensions, 18 Inch', 'GOO GOO', [], /honey/i],
  ['Honey-Can-Do 3-Tier Rolling Cart, Chrome', 'Honey-Can-Do', [], /honey/i],
  ["Barq's Root Beer, 12 Cans", "Barq's", [], /ipa|stout|pack/i],
  ['Space Jam (DVD)', 'Warner', [], /jam/i],
  ['Espresso Brown Wood Nightstand', 'Prepac', [], /espresso|coffee/i],
  ['Carpet Shampoo Formula, 64 oz', 'Bissell', [], /coconut|hydrating/i],
  ['Cinnamon Toast Crunch Cereal', 'General Mills', [], /ground|indonesian|vietnamese/i],
  ['Air Conditioner Window Unit 8000 BTU', 'Midea', [], /conditioner - |shampoo/i],
  ['Soap Dish Bamboo', 'Shea', [], /bar soap|body soap/i],
  ['Blackstone 28 Inch Griddle', 'Blackstone', [], /cover/i],
  ['Hanes Toddler Boys Ankle Socks', 'Hanes', [], /compression|women/i],
  // ...and what has to keep working
  // Near, not the same item: another material, size or set
  ["Allbirds Men's Wool Runner, Natural Grey", 'Allbirds', [], null, 'orange'],
  ["Wrangler Men's Cowboy Cut Slim Fit Jean", 'Wrangler', [], null, 'orange'],
  ['Hydro Flask 32 oz Wide Mouth Bottle Flex Cap', 'Hydro Flask', [], null, 'orange'],
  ['Mens Socks Dress Black Cotton 12 Pack', 'Generic', [], null, 'orange'],
  ['TRUFF Black Truffle Hot Sauce, 6 oz', 'Truff', [], /white/i],
  ['Sony MDR7506 Professional Large Diaphragm Headphone', 'Sony', [], /M1/, 'green'],
  ['Hydro Flask 40 oz All Around Travel Tumbler', 'Hydro Flask', [], null, 'orange'],
  ['Melissa & Doug Wooden Building Blocks Set, 100 Blocks', 'Melissa & Doug', [], null, 'orange'],
  ['Smucker\'s Strawberry Jam, 18 oz', "Smucker's", [], null, 'orange'],
  ['Welch\'s Concord Grape Jelly', "Welch's", [], null, 'orange'],
  ['Pike Place Medium Roast Whole Bean', 'Starbucks', ['Grocery', 'Coffee'], null, 'orange'],
  ['Everyday Crewneck', 'Acme', TOPS, null, 'orange'],
  ['JBL - Endurance Peak 4 - True Wireless Bluetooth Noise Cancelling Sport In-Ear Earbuds - 2025 - Black / Grey', 'JBL', ['Headphones'], null, 'green'],
  ['Ultra Mini Classic Boot', 'UGG®', ['Home', 'Women', 'Shoes', 'Boots'], /^men/i, 'green'],
  ['Clifton 11', 'HOKA', [], /^men/i, 'green', 'women womens'],
  ['Barebells Nutrition Bars - Cookies & Cream - 7.76oz/4pk', 'Barebells', [], null, 'popup'],
  ['Bon Appetit, Gourmet Danish, Variety Pack, 3 oz, 18-Count', 'Bon', [], null, 'quiet'],
  ['Shards of Earth (The Final Architecture Book 1)', 'Adrian Tchaikovsky', [], null, 'green'],
]
const search = async (q) => withoutBlocked((await (await fetch(`${API}?limit=20&q=${encodeURIComponent(q)}`)).json()).results || [], blockStores)
const outcome = (m) => (m.strong ? (m.kind === 'item' ? 'green' : 'orange') : m.matches.length ? 'popup' : 'quiet')
const found = await Promise.all(TITLES.map(([title, brand, categories, , , who]) => findMatches({ site: 'amazon.com', title, brand, categories, who }, swapTypes, search)))
TITLES.forEach(([title, , , wrong, want], i) => {
  const m = found[i], names = m.matches.map(r => r.title)
  check((!wrong || !names.some(n => wrong.test(n))) && (wrong && !/^(green)$/.test(want) || outcome(m) === want), title.slice(0, 60), `${outcome(m)}: ${names.join(' | ')}`)
})
console.log(bad ? `\n${bad} wrong` : '\nall as wanted')
process.exit(bad ? 1 : 0) // or a leftover handle keeps it running
