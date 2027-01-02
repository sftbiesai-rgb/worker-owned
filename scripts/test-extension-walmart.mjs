// The same check as test-extension-amazon.mjs, for Walmart's titles, brands
// and shelves as its product pages give them (it names the record label or
// game publisher as the brand, and calls every record "Music & Performance").
//
//   node scripts/test-extension-walmart.mjs [folder with another extension/ to test]

import { readFileSync } from 'fs'
import './lib/local-search.mjs'
import { resolve, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ext = resolve(process.argv[2] || resolve(root, 'extension'))
const { findMatches, withoutBlocked, SOURCES } = await import(pathToFileURL(resolve(ext, 'lib/match.js')))
const { swapTypes, blockStores } = JSON.parse(readFileSync(resolve(ext, 'data/category-map.json'), 'utf-8'))
const API = process.env.WO_API || SOURCES.worker.site + '/api/search'

// [title, brand, shelf, what should happen, words the first result must (or, with NOT, mustn't) have]
const NOT = (re) => ({ test: (s) => !re.test(s) })
const PAGES = [
  ['Ticket to Ride: Europe Refresh Family Strategy Board Game for Ages 8+, from Asmodee', 'Asmodee', 'Toys', 'not green', NOT(/hegger/i)],
  ['The Lord of the Rings: Duel for Middle-Earth Strategy Board Game for Ages 10+, from Asmodee', 'Asmodee', 'Toys', 'not green', NOT(/season/i)],
  ['Catan - The Game Strategy Board Game for Ages 10 and up, from Asmodee', 'Asmodee', 'Toys', 'green', /catan/i],
  ['CATAN Seafarers Expansion (6th Edition) Family Strategy Board Game for Ages 10+, from Asmodee', 'Asmodee', 'Toys', 'not green'],
  ['Splendor Strategy Board Game for Ages 10 and up, from Asmodee', 'Asmodee', 'Toys', 'green', /splendor/i],
  ['Splendor: Marvel Strategy Board Game for Ages 10 and up, from Asmodee', 'Asmodee', 'Toys', 'not green'],
  ['Clue Classic Mystery Board Game, 2-6 Players, Ages 8+', 'Hasbro', 'Toys', 'green', /clue/i],
  ['Monopoly Disney Stitch Edition Board Game, Ages 8 and up', 'Monopoly', 'Toys', 'not green'],
  ['Sonic Superstars - Nintendo Switch', 'SEGA Games', 'Video Games', 'not green', NOT(/mario/i)],
  ['Paw Patrol World - Nintendo Switch', 'Outright Games', 'Video Games', 'not green', NOT(/yoshi/i)],
  ['Carnival Games - Nintendo Switch', 'Take 2 Interactive', 'Video Games', 'not green', NOT(/gigant/i)],
  ['Super Mario Bros. Wonder - Nintendo Switch - U.S. Edition', 'Nintendo', 'Video Games', 'green', /wonder/i],
  ['The Lodge by Natasha Preston (Paperback)', 'Natasha Preston', 'Books', 'not green', NOT(/cellar/i)],
  ['Lights Out (Paperback)', 'Navessa Allen', 'Books', 'any', NOT(/kit/i)],
  ['The Hunger Games (Hunger Games, Book One) (Paperback)', 'Suzanne Collins', 'Books', 'green', /collins/i],
  ['Michael Jackson - Thriller - Music & Performance - Vinyl', 'Epic', 'Music', 'green', /thriller/i],
  ['Adele - 30 - Music & Performance - Vinyl', 'Columbia Records', 'Music', 'green', /adele\/30/i],
  ['Tom Petty And The Heartbreakers - Greatest Hits (Walmart Exclusive) - Red/Yellow Marble Vinyl 2LP', 'Geffen', 'Music', 'not green'],
  ['LEGO Classic Medium Creative Brick Box 10696 Building Toy Set for Ages 4+', 'LEGO', 'Toys', 'green', /10696/],
  ['LEGO Super Mario Game Boy (72046) Collectible Building Set for Adults', 'LEGO', 'Toys', 'green', /72046/],
  ['Cast Iron Skillet with Lid, TAIMASI 12" Pre-Seasoned Covered Frying Pan', 'TAIMASI', 'Home', 'orange', NOT(/skillet lid/i)],
  ['Klean Kanteen Rise Classic Insulated Water Bottle - Keeps Drinks Cold for 42 Hours', 'Klean Kanteen', 'Home', 'any', NOT(/kid/i)],
  ['Lodge 5 qt Seasoned Cast Iron Dutch Oven with Loop Handles', 'Lodge', 'Home', 'green', /5 q.*dutch/i],
  ['Black Rifle Coffee Company Just Black Whole Bean Coffee, Medium Roast, 10.6 oz', 'Black Rifle Coffee Company', 'Food', 'orange', NOT(/decaf/i)],
  ['Pearhead Chocolate Brown Hardcover Spiral Notebook with 200 College Ruled Pages', 'Pearhead', 'Office Supplies', 'orange', /note|journal/i],
  ['Apple AirPods Pro 3', 'Apple', 'Electronics', 'not green', NOT(/clifton/i)],
]

const search = async (q) => withoutBlocked((await (await fetch(`${API}?limit=20&q=${encodeURIComponent(q)}`)).json()).results || [], blockStores)
const outcome = (m) => (m.strong ? (m.kind === 'item' ? 'green' : 'orange') : m.matches.length ? 'popup' : 'quiet')

const results = await Promise.all(PAGES.map(([title, brand, shelf]) => findMatches({ site: 'walmart.com', title, brand, categories: [shelf] }, swapTypes, search, SOURCES.worker)))
let bad = 0
for (const [i, [title, , , want, words]] of PAGES.entries()) {
  const m = results[i], got = outcome(m), first = m.matches[0]
  const ok = (want === 'any' ? true : want === 'not green' ? got !== 'green' : got === want) && (!words || words.test(first?.title || ''))
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${got.padEnd(6)} ${title.slice(0, 60)}${ok ? '' : ` (wanted ${want})`}${first ? `  ->  ${first.title.slice(0, 60)} @${first.store_name}` : ''}`)
}
console.log(`\n${PAGES.length - bad} of ${PAGES.length} as wanted`)
process.exitCode = bad ? 1 : 0
