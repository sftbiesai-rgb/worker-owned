// The same check as test-extension-amazon.mjs, for purpose-owned shops: what
// should happen for real product titles when "Purpose owned" is chosen.
//
//   node scripts/test-extension-purpose.mjs

import { readFileSync } from 'fs'
import './lib/local-search.mjs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { findMatches, withoutBlocked, SOURCES } from '../extension/lib/match.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { swapTypes, blockStores } = JSON.parse(readFileSync(resolve(root, 'public/data/category-map.json'), 'utf-8'))
const API = process.env.WO_API || SOURCES.purpose.site + '/api/search'

// [title, brand, what should happen, words the first result must have, how many results at least]
// "not green": the exact item isn't carried, so anything but green is fine
const PAGES = [
  ["Patagonia Men's Nano Puff Jacket", 'Patagonia', 'green', /men's nano puff/i],
  ['Patagonia P-6 Logo Responsibili-Tee', 'Patagonia', 'green', /p-6 logo/i],
  ['Cotopaxi Allpa 35L Travel Pack', 'Cotopaxi', 'green', /allpa 35l/i],
  ["Bombas Women's Gripper Slipper Socks", 'Bombas', 'green', /women's gripper/i],
  ['King Arthur Baking Company Unbleached All-Purpose Flour, 5 lb', 'King Arthur', 'green', /all-purpose flour/i],
  ['LEATHERMAN Wave Plus Multitool', 'Leatherman', 'green', /wave\+/i],
  ['YETI Rambler 26 oz Bottle with Chug Cap', 'YETI', 'green', /rambler.*26 oz/i],
  ['Fellow Stagg EKG Electric Gooseneck Kettle', 'Fellow', 'green', /stagg ekg (?!pro)/i],
  // Google Shopping searches
  ['yeti rambler tumbler', '', 'green', /yeti rambler tumbler/i, 0, 'search'],
  ['lodge cast iron skillet', '', 'not green', undefined, 0, 'search'],
  ['owala water bottle', '', 'not green', undefined, 0, 'search'],
  // Another model, or without the batteries
  ['Petzl Actik Core Headlamp', 'Petzl', 'orange', /actik/i],
  ['Milwaukee M18 FUEL 1/2" Hammer Drill Kit', 'Milwaukee', 'orange', /hammer drill/i],
  // Not carried: similar things only
  ["Carhartt Men's Loose Fit Heavyweight Short-Sleeve Pocket T-Shirt", 'Carhartt', 'orange', /men.s.*pocket t-shirt/i],
  ["Darn Tough Men's Hiker Micro Crew Midweight Cushion Hiking Socks", 'Darn Tough', 'orange', /men's.*sock/i],
  // Sold-out listings don't count toward the three
  ["Smartwool Men's Hike Full Cushion Crew Socks", 'Smartwool', 'orange', /sock/i, 3],
  ['Hot Chocolate Nespresso Compatible Capsules Hot Cocoa Pods - Sugar Free - 10 Pod Package', 'Podista', 'orange', /^(?!.*cake).*chocolate/i, 3],
  ['Simply Organic Ground Turmeric Root', 'Simply Organic', 'orange', /turmeric/i],
  ['Hydro Flask Wide Mouth Bottle with Flex Cap 32 oz', 'Hydro Flask', 'not green', /bottle/i],
  // Nothing like it in these shops
  ['Project Hail Mary: A Novel', 'Andy Weir', 'quiet'],
  ['Inside Out 2 (Blu-ray + DVD)', 'Disney', 'quiet'],
  ['LEGO Botanicals Orchid 10311 Artificial', '', 'quiet'],
  ['Papyrus Birthday Card', 'Papyrus', 'quiet'],
]

const search = async (q) => withoutBlocked((await (await fetch(`${API}?limit=20&q=${encodeURIComponent(q)}`)).json()).results || [], blockStores)
const outcome = (m) => (m.strong ? (m.kind === 'item' ? 'green' : 'orange') : m.matches.length ? 'popup' : 'quiet')

const results = await Promise.all(PAGES.map(async ([title, brand, , , , search_]) => findMatches({ site: search_ ? 'google.com' : 'amazon.com', title, brand, ...(search_ && { search: true }) }, swapTypes, search, SOURCES.purpose)))
let bad = 0
for (const [i, [title, , want, words]] of PAGES.entries()) {
  const m = results[i], got = outcome(m)
  const ok = (want === 'any' ? got !== 'quiet' : want === 'not green' ? got !== 'green' : got === want) && (!words || words.test(m.matches[0]?.title || '')) && m.matches.length >= (PAGES[i][4] || 0)
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${got.padEnd(6)} ${title.slice(0, 60)}${ok ? '' : ` (wanted ${want})`}`)
  for (const r of m.matches) console.log(`       $${r.price} ${r.title.slice(0, 80)} @${r.store_name}`)
}
console.log(`\n${PAGES.length - bad} of ${PAGES.length} as wanted`)
process.exitCode = bad ? 1 : 0
