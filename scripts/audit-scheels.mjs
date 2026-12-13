#!/usr/bin/env node
// Compares our Scheels listings with a fresh scrape and drops the dead ones.
// 1. node scripts/scheels-api-search.mjs --dry-run   (~45 min, saves a checkpoint)
// 2. node scripts/audit-scheels.mjs                  (report only)
// 3. node scripts/audit-scheels.mjs --prices         (update prices only, deletes nothing)
//    node scripts/audit-scheels.mjs --write          (also remove the dead ones)
// A missing item isn't always dead: the scraper reads ~10,000 per category and
// skips some live ones, so spot-check before using --write.
// Keeps our section assignments and updates prices; removes anything that is no
// longer in stock online. New products are counted but not added.
import { readFileSync, writeFileSync } from 'fs'

const PRICES = process.argv.includes('--prices')
const WRITE = process.argv.includes('--write')
const FILE = new URL('../public/data/products.json', import.meta.url)
const FEATURED = new URL('../public/data/featured.json', import.meta.url)
const cp = JSON.parse(readFileSync('/tmp/scheels-api-checkpoint.json', 'utf8'))
const ageHours = (Date.now() - new Date(cp.timestamp)) / 36e5
const fresh = new Map(cp.products.filter(p => p.title && p.price).map(p => [`166-scheels-${p.objectID}`, p]))
const all = JSON.parse(readFileSync(FILE, 'utf8'))
const ours = all.filter(p => p.store_name === 'Scheels All Sports')
const dead = new Set(ours.filter(p => !fresh.has(p.id)).map(p => p.id))
const ourIds = new Set(ours.map(p => p.id))
// Our price is the lowest color or size. Show it as "from" when others cost
// more: some are on sale, or the regular price has a range (maxPrice, saved by
// scrapes after Dec 2026; without it, keep whatever the item already says).
const setPrice = (p, f) => {
  const low = f.salePrice || f.price
  p.price = String(low)
  if ((f.maxPrice || f.price) > low) p.priceFrom = true
  else if (f.maxPrice) delete p.priceFrom
}
let repriced = 0
for (const p of ours) {
  const f = fresh.get(p.id)
  if (!f) continue
  const before = p.price
  setPrice(p, f)
  if (p.price !== before) repriced++
}
console.log(`Fresh scrape: ${fresh.size} products, ${ageHours.toFixed(1)}h old`)
console.log(`Ours: ${ours.length} | dead: ${dead.size} (${(100 * dead.size / ours.length).toFixed(1)}%) | price changes: ${repriced} | new on Scheels: ${[...fresh.keys()].filter(id => !ourIds.has(id)).length}`)
console.log('Dead featured picks:', JSON.parse(readFileSync(FEATURED, 'utf8')).filter(p => dead.has(p.id)).map(p => `${p.pick}: ${p.title}`))
// The scraper's last pass goes through every subcategory; without it thousands of live items look dead.
const done = new Set(cp.completedCategories)
const subcats = new Set(cp.products.flatMap(p => p.categories?.categories3 || []))
const missing = [...subcats].filter(c => !done.has(`c3:${c}`))
console.log(`Subcategories scraped: ${subcats.size - missing.length} of ${subcats.size}${missing.length ? ' (NOT FINISHED, run the scraper again with --resume)' : ''}`)
if (PRICES) {
  if (ageHours > 48) { console.error('Refusing to write: the scrape is old'); process.exit(1) }
  writeFileSync(FILE, JSON.stringify(all))
  const picks = JSON.parse(readFileSync(FEATURED, 'utf8'))
  for (const p of picks) {
    const f = fresh.get(p.id)
    if (f) setPrice(p, f)
  }
  writeFileSync(FEATURED, JSON.stringify(picks))
  console.log('Updated prices in products.json and featured.json')
} else if (WRITE) {
  // A partial scrape would look like mass deletions
  if (ageHours > 48 || fresh.size < 80000 || missing.length || dead.size > ours.length * 0.2) { console.error('Refusing to write: the scrape is old, incomplete, or marks over 20% as dead'); process.exit(1) }
  writeFileSync(FILE, JSON.stringify(all.filter(p => !dead.has(p.id))))
  console.log('Wrote products.json')
}
