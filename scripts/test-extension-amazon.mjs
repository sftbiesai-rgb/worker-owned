// Real Amazon titles and brands, as the extension read them on Dec 23 2026,
// run through its matcher against the search. Each one says what should
// happen, so a change that breaks one shows up right away.
//
//   node scripts/test-extension-amazon.mjs

import { readFileSync } from 'fs'
import './lib/local-search.mjs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { findMatches, withoutBlocked } from '../extension/lib/match.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { swapTypes, blockStores } = JSON.parse(readFileSync(resolve(root, 'public/data/category-map.json'), 'utf-8'))
const API = process.env.WO_API || 'https://www.workerowned.info/api/search'

// [title, brand, what should happen, words the first result must have]
// "not green": the exact item isn't carried, so anything but green is fine
const PAGES = [
  ['Project Hail Mary: A Novel', 'Andy Weir', 'green', /hail mary/i],
  ['Atomic Habits: An Easy & Proven Way to Build Good Habits & Break Bad Ones', 'James Clear', 'not green'],
  ["Where the Crawdads Sing: Reese's Book Club", 'Delia Owens', 'green', /crawdads/i],
  ['The Midnight Library: A GMA Book Club Pick: A Novel', 'Matt Haig', 'green', /midnight library/i],
  ['Educated: A Memoir', 'Tara Westover', 'green', /educated/i],
  ['Dune', 'Frank Herbert', 'orange', /^dune$/i],
  ['Braiding Sweetgrass: Indigenous Wisdom, Scientific Knowledge and the Teachings of Plants', 'Robin Wall Kimmerer', 'green', /sweetgrass/i],
  ['Lessons in Chemistry: A Novel', 'Bonnie Garmus', 'orange', /garmus/i],
  ['Fourth Wing (Standard Edition) (The Empyrean, 1)', 'Rebecca Yarros', 'green', /yarros\/fourth wing/i],
  ["Carhartt Men's Loose Fit Heavyweight Short-Sleeve Pocket T-Shirt", 'Carhartt', 'orange', /men's.*carhartt|carhartt men/i],
  ['LEGO Botanicals Orchid 10311 Artificial', '', 'green', /10311/],
  ['LEGO Botanicals Succulents 10309', '', 'green', /10309/],
  ['CATAN Board Game - Embark on a Journey of Discovery and Trade! Civilization Building Strategy Game, Family Game for Kids & Adults, Ages 10+, 3-4 Players, 60-90 Minute Playtime, Made by CATAN Studio', 'CATAN', 'green', /^catan\b/i],
  ['Stonemaier Games: Wingspan by Elizabeth Hargrave', 'Stonemaier Games', 'not green'],
  ['Fleetwood Mac - Rumours', 'Fleetwood Mac', 'green', /rumours/i],
  ['The Legend of Zelda: Tears of the Kingdom - Nintendo Switch (US Version)', '', 'green', /tears of the kingdom/i],
  ['Lodge Pre-Seasoned Cast Iron Skillet, PFAS-Free, 10.25 Inches', 'Lodge', 'green', /10\.25/],
  ['DEWALT 20V MAX* Cordless Drill/Driver Kit with Screwdriver/Drill Bit Set, 100-Piece (DCD771C2 & DWA2FTS100)', 'DEWALT', 'not green'],
  ['Hoka Mens Clifton 9', '', 'orange', /clifton/i],
  ["Darn Tough Vermont Men's Light Hiker Micro Crew Lightweight Hiking Socks", '', 'green', /darn tough men's light hiker micro crew/i],
  ["Darn Tough Men's Hiker Micro Crew Midweight Cushion Hiking Socks", '', 'orange', /darn tough/i],
  ['Hydro Flask Water Bottle - Insulated Stainless Steel - Wide Mouth Chug Lid, Non Spill, Leakproof in 40 Oz Tonal Birch Gray', 'Hydro Flask', 'any', /hydro flask.*bottle.*40/i],
  ['Crocs Unisex Adult Classic Clog', '', 'green', /^crocs classic clogs$/i],
  ['CeraVe Moisturizing Cream, Face & Body Moisturizer for Dry Skin, 19oz', 'CeraVe', 'green', /cerave/i],
  ['The Women: A Novel', 'Kristin Hannah', 'green', /the women/i],
  ['Starbucks Ground Coffee French Roast, 18 oz Bag', 'Starbucks', 'orange', /coffee/i],
  ['Anker Power Bank, 20,000mAh Portable Charger with 22.5W Max Fast Charging, 2 USB-A, 1 USB-C for iPhone 16/15/14/13/12 Series', 'Anker', 'orange', /power bank/i],
  ['Instant Pot Duo 6 Qt 7-in-1 Electric Pressure Cooker, Stainless Steel', 'Instant Pot', 'quiet'],
  ['The Quencher® H2.0 FlowState™ Tumbler | 40 OZ', 'STANLEY', 'any', /stanley/i],
  ['Rumours', '', 'not green'],
  ['Rumours', 'Fleetwood Mac', 'green', /fleetwood mac\/rumours/i],
  ["Smartwool Men's Hike Full Cushion Crew Socks", 'Smartwool', 'orange', /^men's smartwool/i],
  ['The Quencher® H2.0 FlowState™ Tumbler | 40 OZ', '', 'green', /stanley/i],
  ["Smartwool Men's Hike Full Cushion Crew Socks", '', 'orange', /^men's smartwool/i],
  ['Hot Chocolate Nespresso Compatible Capsules Hot Cocoa Pods - Sugar Free - 10 Pod Package', '', 'orange', /cocoa|chocolate/i],
  ['Amazon Echo Dot (5th gen), Vibrant sounding speaker, Great for bedrooms, dining rooms and offices, Designed for Alexa+, Charcoal', 'Amazon', 'quiet'],
  ['Yankee Candle Soft Blanket Scented, Classic 22oz Large Jar Single Wick Candle, Over 110 Hours of Burn Time', '', 'orange', /candle/i],
]

const search = async (q) => withoutBlocked((await (await fetch(`${API}?limit=20&q=${encodeURIComponent(q)}`)).json()).results || [], blockStores)
const outcome = (m) => (m.strong ? (m.kind === 'item' ? 'green' : 'orange') : m.matches.length ? 'popup' : 'quiet')

const results = await Promise.all(PAGES.map(async ([title, brand]) => findMatches({ site: 'amazon.com', title, brand }, swapTypes, search)))
let bad = 0
for (const [i, [title, , want, words]] of PAGES.entries()) {
  const m = results[i], got = outcome(m)
  const ok = (want === 'any' ? got !== 'quiet' : want === 'not green' ? got !== 'green' : got === want) && (!words || words.test(m.matches[0]?.title || ''))
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${got.padEnd(6)} ${title.slice(0, 60)}${ok ? '' : ` (wanted ${want})`}`)
  for (const r of m.matches) console.log(`       $${r.price} ${r.title.slice(0, 80)} @${r.store_name}`)
}
console.log(`\n${PAGES.length - bad} of ${PAGES.length} as wanted`)
process.exitCode = bad ? 1 : 0
