// Runs the extension's matcher against sample product titles from big stores
// and the workerowned.info search, and prints what the extension would do.
// Use it to tune STRONG/WEAK in extension/lib/match.js and the swap table in
// scripts/build-extension-data.mjs.
//
//   node scripts/test-extension-match.mjs            # all samples
//   node scripts/test-extension-match.mjs "socks"    # only titles containing "socks"
//   node scripts/test-extension-match.mjs --bulk     # ~640 titles from scripts/extension-test-titles.tsv,
//                                                    # summary + flagged blinks, full report to --out file

import { readFileSync } from 'fs'
import './lib/local-search.mjs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { findMatches, hasBrand, withoutBlocked } from '../extension/lib/match.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { swapTypes, blockStores } = JSON.parse(readFileSync(resolve(root, 'public/data/category-map.json'), 'utf-8'))
const API = process.env.WO_API || 'https://www.workerowned.info/api/search'

const SAMPLES = [
  // Books / music / movies / games: want the exact item
  { site: 'amazon', title: 'Project Hail Mary: A Novel', brand: 'Andy Weir' },
  { site: 'amazon', title: 'The Women: A Novel', brand: 'Kristin Hannah' },
  { site: 'amazon', title: 'Braiding Sweetgrass: Indigenous Wisdom, Scientific Knowledge and the Teachings of Plants', brand: 'Robin Wall Kimmerer' },
  { site: 'amazon', title: 'Dune (Deluxe Edition)', brand: 'Frank Herbert' },
  { site: 'amazon', title: 'Rumours [Vinyl LP]', brand: 'Fleetwood Mac' },
  { site: 'amazon', title: 'Abbey Road (Remastered)', brand: 'The Beatles' },
  { site: 'target', title: 'Taylor Swift - The Tortured Poets Department (Target Exclusive, Vinyl)', brand: 'Taylor Swift' },
  { site: 'amazon', title: 'Drukqs [4 LP]', brand: 'Aphex Twin' },
  { site: 'amazon', title: 'Everything Everywhere All at Once [Blu-ray]', brand: 'A24' },
  { site: 'target', title: 'Catan Board Game', brand: 'Catan Studio' },
  { site: 'walmart', title: 'Ticket to Ride Board Game', brand: 'Days of Wonder' },
  { site: 'amazon', title: 'The Legend of Zelda: Tears of the Kingdom - Nintendo Switch', brand: 'Nintendo' },
  { site: 'amazon', title: 'Wingspan Board Game', brand: 'Stonemaier Games' },
  // Apparel / shoes / gear
  { site: 'amazon', title: "Nike Men's Air Zoom Pegasus 40 Running Shoes", brand: 'Nike' },
  { site: 'nike', title: 'Nike Air Force 1 \'07', brand: 'Nike' },
  { site: 'amazon', title: "Carhartt Men's Loose Fit Heavyweight Short-Sleeve Pocket T-Shirt", brand: 'Carhartt' },
  { site: 'amazon', title: "Levi's Men's 505 Regular Fit Jeans", brand: "Levi's" },
  { site: 'rei', title: 'Patagonia Better Sweater Fleece Jacket - Men\'s', brand: 'Patagonia' },
  { site: 'amazon', title: 'YETI Rambler 20 oz Tumbler, Stainless Steel, Vacuum Insulated', brand: 'YETI' },
  { site: 'amazon', title: 'Darn Tough Hiker Micro Crew Midweight with Cushion Sock', brand: 'Darn Tough' },
  { site: 'amazon', title: 'Hanes Men\'s Socks, X-Temp Cushioned Crew Socks, 12-Pair Pack', brand: 'Hanes' },
  { site: 'walmart', title: 'Wilson NBA Authentic Indoor/Outdoor Basketball, Size 7', brand: 'Wilson' },
  // Swap types: any good one will do
  { site: 'amazon', title: 'Starbucks Dark Roast Whole Bean Coffee, French Roast, 100% Arabica, 1 bag (28 oz)', brand: 'Starbucks' },
  { site: 'target', title: 'Folgers Classic Roast Medium Roast Ground Coffee - 25.9oz', brand: 'Folgers' },
  { site: 'amazon', title: 'Lavazza Espresso Italiano Whole Bean Coffee Blend, Medium Roast, 2.2 Pound Bag', brand: 'Lavazza' },
  { site: 'amazon', title: 'Twinings Earl Grey Black Tea, 100 Individually Wrapped Tea Bags', brand: 'Twinings' },
  { site: 'walmart', title: 'Hershey\'s Milk Chocolate Candy Bars, 1.55 oz (6 Count)', brand: "Hershey's" },
  { site: 'amazon', title: 'Lindt EXCELLENCE 70% Cocoa Dark Chocolate Bar, 3.5 oz', brand: 'Lindt' },
  { site: 'amazon', title: "Dr. Bronner's - Pure-Castile Bar Soap (Peppermint, 5 ounce, 6-Pack)", brand: "Dr. Bronner's" },
  { site: 'amazon', title: 'Leuchtturm1917 A5 Medium Hardcover Notebook, Dotted', brand: 'Leuchtturm1917' },
  { site: 'amazon', title: 'Cholula Original Hot Sauce, 5 fl oz', brand: 'Cholula' },
  { site: 'amazon', title: 'McCormick Ground Cinnamon, 7.12 oz', brand: 'McCormick' },
  { site: 'amazon', title: 'Gildan Men\'s Crew T-Shirts, Multipack, Style G1100', brand: 'Gildan' },
  // Must NOT swap (lookalikes)
  { site: 'amazon', title: 'Mr. Coffee 12-Cup Coffee Maker, Programmable', brand: 'Mr. Coffee' },
  { site: 'amazon', title: 'Ember Temperature Control Smart Mug 2, 10 Oz', brand: 'Ember' },
  { site: 'target', title: 'Hamilton Beach Electric Tea Kettle 1.7L', brand: 'Hamilton Beach' },
  // Probably no worker-owned match: should stay quiet
  { site: 'bestbuy', title: 'Apple - AirPods Pro 2 (USB-C)', brand: 'Apple' },
  { site: 'amazon', title: 'Ring Video Doorbell, Satin Nickel', brand: 'Ring' },
  { site: 'walmart', title: 'Tide PODS Laundry Detergent Pacs, Original Scent, 81 Count', brand: 'Tide' },
  { site: 'amazon', title: 'Samsung 65-Inch Class OLED 4K S90D Series Smart TV', brand: 'Samsung' },
  { site: 'amazon', title: 'DEWALT 20V MAX Cordless Drill and Impact Driver Kit', brand: 'DEWALT' },
]

const cache = new Map()
async function search(q) {
  if (cache.has(q)) return cache.get(q)
  const res = await fetch(`${API}?q=${encodeURIComponent(q)}&limit=20`)
  const data = await res.json()
  const results = withoutBlocked((data.results || []).slice(0, 20), blockStores)
  cache.set(q, results)
  return results
}

const args = process.argv.slice(2)
if (args.includes('--bulk')) {
  const { writeFileSync } = await import('fs')
  const rows = readFileSync(resolve(root, 'scripts/extension-test-titles.tsv'), 'utf-8')
    .trim().split('\n').slice(1).map(l => { const [site, brand, title] = l.split('\t'); return { site, brand, title } })
  const out = []
  let i = 0
  async function worker() {
    while (i < rows.length) {
      const s = rows[i++]
      try { out.push({ s, m: await findMatches(s, swapTypes, search) }) } catch (e) { out.push({ s, m: { kind: 'error', matches: [], error: e.message } }) }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  const action = (m) => (m.kind === 'error' ? 'error' : m.strong ? (m.kind === 'item' ? 'green' : 'orange') : m.matches.length ? 'popup' : 'quiet')
  const tally = {}
  const lines = ['action\tsite\tbrand\ttitle\tscore\tmatch\tstore\tflag\topen']
  const flagged = []
  const review = []
  for (const { s, m } of out) {
    const a = action(m)
    tally[a] = (tally[a] || 0) + 1
    const top = m.matches[0]
    // A green blink on a different brand is the likeliest wrong match
    const flag = a === 'green' && s.brand && !hasBrand(s, top) ? 'other-brand' : ''
    if (a === 'green' || a === 'orange') review.push({ a, s, m })
    if (flag) flagged.push({ s, m })
    lines.push([a, s.site, s.brand, s.title, top?.score?.toFixed(2) ?? '', top?.title ?? '', top?.store_name ?? '', flag, m.openUrl ?? ''].join('\t'))
  }
  const outPath = args[args.indexOf('--out') + 1] && args.includes('--out') ? args[args.indexOf('--out') + 1] : '/dev/null'
  writeFileSync(outPath, lines.join('\n') + '\n')
  console.log(`${rows.length} titles:`, tally)
  const bySite = {}
  for (const { s, m } of out) { const k = s.site; bySite[k] ||= {}; const a = action(m); bySite[k][a] = (bySite[k][a] || 0) + 1 }
  console.log('by site:', JSON.stringify(bySite))
  console.log(`\n${flagged.length} green blinks on a different brand:`)
  for (const { s, m } of flagged) console.log(`  ${m.matches[0].score.toFixed(2)}  ${s.title.slice(0, 60)}  ->  ${m.matches[0].title.slice(0, 60)} @${m.matches[0].store_name}`)
  process.exit(0)
}

const filter = process.argv[2]?.toLowerCase()
const counts = { blink: 0, popup: 0, quiet: 0 }
for (const s of SAMPLES) {
  if (filter && !s.title.toLowerCase().includes(filter)) continue
  const m = await findMatches(s, swapTypes, search)
  const action = m.strong ? 'BLINK' : m.matches.length ? 'popup' : 'quiet'
  counts[action === 'BLINK' ? 'blink' : action] = (counts[action === 'BLINK' ? 'blink' : action] || 0) + 1
  console.log(`\n[${action}] ${s.site}: ${s.title}  (${s.brand})`)
  if (m.kind === 'swap' || m.kind === 'near') {
    console.log(`   ${m.kind} "${m.label}" -> ${m.openUrl}`)
    for (const r of m.matches.slice(0, 3)) console.log(`     · ${r.title.slice(0, 70)} @${r.store_name}`)
  } else if (m.kind === 'item') {
    console.log(`   q="${m.query}" -> ${m.openUrl}`)
    for (const r of m.matches.slice(0, 3)) console.log(`     ${r.score.toFixed(2)} ${r.title.slice(0, 70)} @${r.store_name}`)
  }
}
console.log(`\n${counts.blink} blink, ${counts.popup} popup, ${counts.quiet} quiet`)
