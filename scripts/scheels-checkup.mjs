#!/usr/bin/env node
// Routine Scheels cleanup for the listings people actually see.
//   node scripts/scheels-checkup.mjs              list visible items worth opening in Chrome
//   node scripts/scheels-checkup.mjs --all        same, but every visible Scheels item
//   node scripts/scheels-checkup.mjs --remove A B drop items confirmed gone (the part after /p/)
//   node scripts/scheels-checkup.mjs --mark       flag every suspect `unsure`, so it lists last
//   node scripts/scheels-checkup.mjs --live A B   clear the flag on items confirmed for sale
// "Visible" = homepage picks, popular picks, gift guide, first page of each category.
// Suspects come from the last scrape (.cache/scheels-missing.json); some are still
// for sale, so open each page before removing it.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const at = p => resolve(root, p)
const read = p => JSON.parse(readFileSync(at(p), 'utf8'))
const code = p => (p.url || '').match(/scheels\.com\/p\/([^/?#]+)/)?.[1]
const CATALOG = 'public/data/products.json', PICKS = 'public/data/featured.json'
const POPULAR = 'public/data/featured-categories.json', GIFTS = 'src/data/gift-guide.json'
const CACHE = '.cache/scheels-missing.json', CHECKPOINT = '/tmp/scheels-api-checkpoint.json'

const args = process.argv.slice(2)
if (args[0] === '--remove') {
  const gone = new Set(args.slice(1))
  const keep = p => !gone.has(code(p))
  const products = read(CATALOG)
  const kept = products.filter(keep)
  const byId = new Map(kept.map(p => [p.id, p]))
  const fresh = p => (code(p) && byId.has(p.id) ? { ...p, price: byId.get(p.id).price, priceFrom: byId.get(p.id).priceFrom } : p)
  const tidy = list => list.filter(keep).map(fresh)
  const gifts = read(GIFTS), popular = read(POPULAR)
  for (const s of gifts) s.products = tidy(s.products)
  for (const k of Object.keys(popular)) popular[k] = tidy(popular[k])
  const indented = readFileSync(at(GIFTS), 'utf8').startsWith('[\n')
  writeFileSync(at(CATALOG), JSON.stringify(kept))
  writeFileSync(at(PICKS), JSON.stringify(tidy(read(PICKS))))
  writeFileSync(at(POPULAR), JSON.stringify(popular))
  writeFileSync(at(GIFTS), JSON.stringify(gifts, null, indented ? 2 : 0))
  console.log(`Removed ${products.length - kept.length} of ${gone.size} from the catalog`)
  for (const s of gifts) console.log(`  gift guide ${s.id}: ${s.products.length} left`)
  for (const [k, v] of Object.entries(popular)) console.log(`  popular ${k}: ${v.length} left`)
  process.exit(0)
}

// Keep the suspect list somewhere /tmp cleanups can't reach
if (existsSync(CHECKPOINT) && (!existsSync(at(CACHE)) || statSync(CHECKPOINT).mtimeMs > statSync(at(CACHE)).mtimeMs)) {
  const seen = new Set(JSON.parse(readFileSync(CHECKPOINT, 'utf8')).products.map(p => p.objectID))
  mkdirSync(at('.cache'), { recursive: true })
  writeFileSync(at(CACHE), JSON.stringify(read(CATALOG).map(code).filter(c => c && !seen.has(c))))
}
if (args[0] === '--live') {
  const ok = new Set(args.slice(1))
  writeFileSync(at(CACHE), JSON.stringify(read(CACHE).filter(c => !ok.has(c))))
}
if (args[0] === '--live' || args[0] === '--mark') {
  const suspects = new Set(read(CACHE)), products = read(CATALOG)
  let n = 0
  for (const p of products) {
    if (code(p) && suspects.has(code(p))) { p.unsure = true; n++ } else delete p.unsure
  }
  writeFileSync(at(CATALOG), JSON.stringify(products))
  console.log(`${n} listings flagged unsure`)
  process.exit(0)
}
const missing = new Set(existsSync(at(CACHE)) ? read(CACHE) : [])
const visible = [
  ...read(PICKS), ...Object.values(read(POPULAR)).flat(), ...read(GIFTS).flatMap(s => s.products),
  ...readdirSync(at('public/data/browse'), { withFileTypes: true }).filter(d => d.isDirectory())
    .map(d => `public/data/browse/${d.name}/page-1.json`).filter(f => existsSync(at(f))).flatMap(read),
]
const out = new Map(visible.filter(p => code(p) && (args.includes('--all') || missing.has(code(p)))).map(p => [code(p), p.title]))
for (const [c, t] of out) console.log(`https://www.scheels.com/p/${c}  ${t}`)
console.log(`${out.size} to check`)
