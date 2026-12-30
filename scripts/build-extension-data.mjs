// Generates category-map.json for the Chrome extension.
// Maps Amazon breadcrumb categories to WorkerOwned sections with product counts and store names.

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { createHash } from 'crypto'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

const productsPath = resolve(root, 'public/data/products.json')
if (!existsSync(productsPath)) {
  console.log('products.json not found — skipping extension data build')
  process.exit(0)
}

const products = JSON.parse(readFileSync(productsPath, 'utf-8'))

// Amazon breadcrumb text → WorkerOwned section slug
// Multiple Amazon categories can map to the same section
const AMAZON_TO_SECTION = {
  // Books
  'Books': 'books',
  'Kindle Store': 'books',
  'Kindle eBooks': 'books',
  'Audible Books & Originals': 'books',
  // Music
  'CDs & Vinyl': 'music',
  'Digital Music': 'music',
  // Movies & TV
  'Movies & TV': 'movies-tv',
  'Blu-ray': 'movies-tv',
  'DVD': 'movies-tv',
  'Prime Video': 'movies-tv',
  // Games
  'Video Games': 'games',
  'Toys & Games': 'games',
  'Board Games': 'games',
  'Card Games': 'games',
  // Sporting Goods
  'Sports & Outdoors': 'sporting-goods',
  'Exercise & Fitness': 'sporting-goods',
  'Cycling': 'sporting-goods',
  'Hunting & Fishing': 'sporting-goods',
  // Apparel
  'Clothing, Shoes & Jewelry': 'apparel',
  'Women\'s Fashion': 'apparel',
  'Men\'s Fashion': 'apparel',
  'Girls\' Fashion': 'apparel',
  'Boys\' Fashion': 'apparel',
  'Luggage': 'apparel',
  // Food & Drink
  'Grocery & Gourmet Food': 'food-pantry',
  'Pantry Staples': 'food-pantry',
  // Coffee & Tea
  'Coffee': 'coffee-tea',
  'Tea': 'coffee-tea',
  'Coffee, Tea & Espresso': 'coffee-tea',
  // Personal Care
  'Beauty & Personal Care': 'personal-care',
  'Health & Household': 'personal-care',
  'Vitamins & Dietary Supplements': 'personal-care',
  'Health, Household & Baby Care': 'personal-care',
  // Home Goods
  'Home & Kitchen': 'home-goods',
  'Kitchen & Dining': 'home-goods',
  'Arts, Crafts & Sewing': 'home-goods',
  'Handmade Products': 'home-goods',
  'Garden & Outdoor': 'home-goods',
  'Beer, Wine & Spirits': 'food-pantry',
  // Tech & Software
  'Software': 'tech-software',
  'Apps & Games': 'tech-software',
}

// Section slug → display label
const SECTION_LABELS = {
  'coffee-tea': 'Coffee & Tea',
  'media-publishing': 'Media & Publishing',
  'books': 'Books',
  'movies-tv': 'Movies & TV',
  'food-pantry': 'Food & Drink',
  'apparel': 'Apparel',
  'art-prints': 'Art & Prints',
  'music': 'Music',
  'home-goods': 'Home Goods & Services',
  'personal-care': 'Personal Care',
  'games': 'Games',
  'tech-software': 'Tech & Software',
  'sporting-goods': 'Sporting Goods & Outdoors',
}

// Section slug → section name in products.json
const SECTION_NAMES = {
  'coffee-tea': 'Coffee & Tea',
  'media-publishing': 'Media & Publishing',
  'books': 'Books',
  'movies-tv': 'Movies & TV',
  'food-pantry': 'Food & Drink',
  'apparel': 'Apparel',
  'art-prints': 'Art & Prints',
  'music': 'Music',
  'home-goods': 'Home Goods & Services',
  'personal-care': 'Personal Care',
  'games': 'Games',
  'tech-software': 'Tech & Software',
  'sporting-goods': 'Sporting Goods & Outdoors',
}

// Build section stats from products
const sectionStats = {}

for (const p of products) {
  const sectionName = p.site_section
  // Find the slug for this section name
  const slug = Object.entries(SECTION_NAMES).find(([, name]) => name === sectionName)?.[0]
  if (!slug) continue

  if (!sectionStats[slug]) {
    sectionStats[slug] = { count: 0, stores: new Map() }
  }
  sectionStats[slug].count++

  const storeName = p.store_name
  if (!sectionStats[slug].stores.has(storeName)) {
    sectionStats[slug].stores.set(storeName, { count: 0, ownershipType: p.ownership_type })
  }
  sectionStats[slug].stores.get(storeName).count++
}

// Build the sections object
const sections = {}
for (const [slug, stats] of Object.entries(sectionStats)) {
  // Sort stores by product count, take top 6
  const sortedStores = [...stats.stores.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)

  sections[slug] = {
    label: SECTION_LABELS[slug],
    count: stats.count,
    storeCount: stats.stores.size,
    stores: sortedStores.map(([name, info]) => ({
      name,
      ownershipType: info.ownershipType,
    })),
    url: `/${slug}`,
  }
}

// Stores already in the directory: the extension stays quiet on their own
// sites (no point suggesting an alternative to Bull Moose on Bull Moose).
const skipDomains = new Set(['workerowned.info', 'purposeowned.info'])
const hostOf = (u) => {
  try { return new URL(u).hostname.replace(/^www\./, '') } catch { return null }
}
const marketplacePath = resolve(root, 'worker-owned-marketplace.json')
if (existsSync(marketplacePath)) {
  for (const c of JSON.parse(readFileSync(marketplacePath, 'utf-8'))) {
    const h = hostOf(c.url)
    if (h) skipDomains.add(h)
  }
}
for (const p of products) {
  for (const u of [p.store_url, p.url]) {
    const h = hostOf(u)
    if (h) skipDomains.add(h)
  }
}
// Big marketplaces that a few directory stores sell through: never skip these.
for (const h of ['amazon.com', 'etsy.com', 'ebay.com', 'walmart.com', 'target.com', 'store.steampowered.com', 'bandcamp.com', 'shopify.com', 'bookshop.org']) {
  skipDomains.delete(h)
}

// Purpose-owned stores (purposeowned/site): when purpose-owned searching is
// on, the extension stays quiet on their own sites too
const purposeSkipDomains = new Set(['purposeowned.vercel.app'])
const purposePath = resolve(root, 'purposeowned/site/public/data/search.json')
if (existsSync(purposePath)) {
  for (const s of JSON.parse(readFileSync(purposePath, 'utf-8')).s || []) {
    for (const u of [s.u, s.up]) {
      const h = hostOf(u)
      if (h) purposeSkipDomains.add(h)
    }
  }
}
for (const h of ['amazon.com', 'etsy.com', 'ebay.com', 'walmart.com', 'target.com', 'shopify.com', 'bookshop.org', 'myshopify.com']) {
  purposeSkipDomains.delete(h)
}

// "Same kind of thing" swaps. For these product types the brand doesn't
// matter much (any good coffee will do), so instead of hunting for the exact
// item the extension searches for the type plus a few kept attributes
// ("dark roast whole bean coffee") and opens those search results.
//   match:   regex (case-insensitive) on the product title + breadcrumbs
//   exclude: regex that rules a page out even if match hits
//   query:   the base search words for the type
//   keep:    attribute words carried over from the title when present
//   label:   popup copy
//   cat:     optional site section the search is limited to
//   only:    regex a result's title must match to count ("yarn" results that are yarn)
//   drop:    regex that rules a result out (root beer for beer, THC bars for chocolate)
//   alone:   also search each kept attribute on its own, before the base query
//            ("stout" when "stout beer" finds nothing)
//   fallback: searches tried last, when the type's own searches come up short
const SWAP_TYPES = [
  {
    // Before coffee and chocolate: pods need pods, and hot chocolate isn't a bar
    match: '\\b(hot (chocolate|cocoa)|cocoa mix|drinking chocolate)\\b',
    exclude: '\\b(maker|machine|frother|mug|cup|pot|kettle|candle|book|bombs?|pods?|capsules?|dvd|blu ?ray)s?\\b',
    query: 'hot chocolate',
    keep: ['peppermint', 'dark', 'white', 'spicy', 'organic'],
    only: '\\bhot (chocolate|cocoa)s?\\b',
    drop: '\\b(mugs?|cups?|cakes?|cookies?|candles?|ornaments?|soaps?|balm|books?|recipes?|coffee|tea|socks?|thc|cbd|\\d+ ?mg)\\b',
    fallback: ['hot cocoa'],
    label: 'Hot chocolate from worker-owned makers',
  },
  {
    match: '\\b(k ?cups?|(coffee|espresso) pods?)\\b',
    exclude: '\\b(maker|machine|brewer|holder|organizer|drawer|storage|reusable|refillable|filter|descal\\w*|nespresso|vertuo|cocoa|chocolate|tea|cider)s?\\b',
    query: 'k-cup',
    keep: ['dark roast', 'medium roast'],
    only: '\\b(k ?cups?|pods?)\\b',
    drop: '\\b(tea|cocoa|chocolate|cider|holder)\\b',
    fallback: ['coffee pods'],
    label: 'Coffee pods from worker-owned shops',
  },
  {
    match: '\\b(coffee|espresso)\\b',
    exclude: '\\b(maker|machine|grinder|mill|mug|cup|table|filter|pod holder|brewer|press|kettle|scale|carafe|pot|creamer|tumbler|frother|dripper|book|k ?cup|pod|capsule|nespresso|vertuo|syrup|trousers?|pants?|joggers?|leggings?|shorts?|jeans?|skirts?|dress(es)?|shirts?|tees?|hoodies?|sweatshirts?|sweaters?|jackets?|boots?|shoes?|sneakers?|sandals?|run)s?\\b',
    query: 'coffee',
    keep: ['decaf', 'espresso', 'cold brew', 'whole bean', 'ground', 'dark roast', 'medium roast', 'light roast', 'french roast', 'organic', 'colombia', 'ethiopia', 'guatemala', 'sumatra', 'peru', 'mexico'],
    // Unroasted beans aren't a swap for a bag of coffee
    drop: '\\b(green coffee|home roasting|unroasted|roast your own|coffee (scrub|soap|candle))\\b',
    label: 'Coffee from worker-owned roasters',
  },
  {
    match: '\\btea\\b',
    exclude: '\\b(kettle|pot|cup|mug|towel|infuser|strainer|light|tree|party|set|book|table)s?\\b',
    query: 'tea',
    keep: ['green', 'black', 'chai', 'earl grey', 'oolong', 'herbal', 'chamomile', 'mint', 'rooibos', 'matcha', 'decaf', 'organic', 'loose leaf'],
    drop: '\\b(tea tree|towels?|infusers?|kettles?|teapots?|shampoo|soap|candles?|books?)\\b',
    label: 'Tea from worker-owned shops',
  },
  {
    match: '\\b(chocolate|cocoa|candy bar)\\b',
    exclude: '\\b(mold|oat|oatmeal|fountain|book|scented|candle|color|granola|protein|cereal|cookie|cracker|kind|spread|nutella|brownie|syrup|pudding|frosting|cake|ice cream|whey|shake|pretzel|labrador|notebook|journal|planner|brown)s?\\b',
    query: 'chocolate',
    keep: ['dark', 'milk', 'white', 'hot cocoa', 'cocoa', 'almond', 'sea salt', 'mint', 'caramel', 'organic', 'bar', 'baking'],
    // Cannabis and CBD edibles aren't a swap for a candy bar
    drop: '\\b(\\d+ ?mg|thc|cbd|cannabis|hemp|infused|delta|gumm(y|ies)|recipes?|cookbook|muffin|pancake|brownie|cakes?)\\b',
    label: 'Chocolate from worker-owned makers',
  },
  {
    match: '\\bsocks?\\b',
    exclude: '\\b(sock monkey|puppet|knitting|yarn|(liner|boot sock) bag|wind ?socks?|wind sock|sock (drawer|organizer|aid|darner))\\b',
    query: 'socks',
    keep: ['wool', 'merino', 'cotton', 'organic', 'hiking', 'running', 'crew', 'ankle', 'compression', 'kids', 'women', 'men'],
    label: 'Socks from worker-owned shops',
  },
  {
    match: '\\b(t ?shirts?|tees?)\\b',
    exclude: '\\b(golf tees?|tee ball|tee time|graphic novel|pvc|t ?shirt dress|baseball tee|batting tee)\\b',
    // Shops file these under "Tops + Tees" too
    other: '\\b(cami(sole)?s?|tanks?|hoodies?|sweatshirts?|sweaters?|cardigans?|pullovers?|jackets?|vests?|blouses?|bodysuits?|dress(es)?|jeans?|pants?|leggings?|shorts?|skirts?|polos?|button ?(up|down)s?|flannels?|bras?|bralettes?)\\b',
    query: 't-shirt',
    keep: ['organic', 'cotton', 'long sleeve', 'women', 'men', 'kids', 'pocket'],
    label: 'T-shirts from worker-owned shops',
  },
  {
    match: '\\b(soap|body wash|shampoo|conditioner|lotion|deodorant|lip balm)\\b',
    exclude: '\\b(dispenser|dish|holder|dishwasher|laundry|mold|carpet|vacuum|upholstery|car wash|air|btu|fabric|leather|dogs?|puppy|cats?|pets?|horses?)\\b',
    query: '',
    keep: ['bar soap', 'soap', 'body wash', 'shampoo', 'conditioner', 'lotion', 'deodorant', 'lip balm', 'unscented', 'lavender', 'oatmeal', 'peppermint'],
    label: 'Personal care from worker-owned makers',
  },
  {
    match: '\\b(notebooks?|journals?|sketchbooks?|planners?)\\b',
    exclude: '\\b(laptop|computer|chromebook|macbook|jupyter|(journals?|planners?|notebooks?) (pens?|stickers?|stencils?|covers?|refills?|supplies|paper))\\b|^the notebook\\b',
    query: '',
    keep: ['notebook', 'journal', 'sketchbook', 'planner', 'dot grid', 'lined', 'blank'],
    drop: '\\b(healing|reflection|medtime|pill)\\b',
    label: 'Notebooks and journals from worker-owned shops',
  },
  {
    match: '\\bhot sauce\\b',
    exclude: '',
    query: 'hot sauce',
    keep: ['habanero', 'chipotle', 'jalapeno', 'ghost pepper', 'garlic', 'verde'],
    label: 'Hot sauce from worker-owned makers',
  },
  {
    match: '\\b(spices?|seasoning|peppercorns?|cinnamon|cumin|paprika|turmeric)\\b',
    exclude: '\\b(rack|grinder|jar|organizer|candle|spice girls|toast|crunch|cereal|capsules?|softgels?|tablets?|curcumin|supplements?|gum|rolls?|toothpaste|candy|mints?|cookies?)s?\\b',
    query: '',
    keep: ['cinnamon', 'cumin', 'paprika', 'turmeric', 'peppercorn', 'black pepper', 'oregano', 'chili', 'curry', 'seasoning', 'organic'],
    drop: '\\b(essential oil|fast acting|supplements?|extract|tincture|drops|capsules?|tablets?|gumm(y|ies)|cereal|granola|soap|lotion|balm|cleansing|cleanser|cream|serum|mask|candle|tea|syrup|placemats?|bowls?|plates?|napkins?|top|dress|pants|shirt|sweater|kraut|blu ?ray|dvd)\\b',
    label: 'Spices from worker-owned shops',
  },
  {
    match: '\\b(beer|ale|ipa|lager|stout|porter)\\b',
    exclude: '\\b(glass|mug|stein|koozie|opener|fridge|book|bong|pong|kit|brewing|homebrew|homebrewing)s?\\b|\\b(root beer|ginger (beer|ale)|butter ?beer|soda|beer (bread|batter|brats?|cheese))\\b',
    query: 'beer',
    keep: ['ipa', 'stout', 'porter', 'lager', 'pilsner', 'pale ale', 'sour', 'amber'],
    // A plain "beer" search is mostly beer books; brewery glasses, tees and
    // root beer aren't beer either. Breweries list beers by style, so the
    // style is searched on its own, and IPAs (what most breweries carry) last.
    cat: 'Food & Drink',
    drop: '\\b(root beer|ginger beer|ginger ale|mustard|cask|sauce|kit|recipe|cheese|brats?|bread|soap|candle|gift card)\\b',
    alone: true,
    fallback: ['ipa'],
    label: 'Beer from worker-owned breweries',
  },
  {
    match: '\\bslippers?\\b',
    exclude: '\\b(ruby|book|dvd|ornaments?|glass|costume)\\b',
    query: 'slippers',
    keep: ['men', 'women', 'kids', 'moccasin', 'wool', 'sheepskin', 'fleece', 'clog', 'scuff', 'bootie'],
    label: 'Slippers from worker-owned shops',
  },
  {
    match: '\\b(beanies?|winter hats?|knit hats?|toques?|pom ?pom hats?|watch caps?|watch hats?)\\b',
    exclude: '\\b(beanie bab(y|ies)|beanie boos?|book|plush)\\b',
    query: 'beanie',
    keep: ['wool', 'merino', 'pom', 'cuffed', 'fleece', 'kids'],
    label: 'Winter hats from worker-owned shops',
  },
  {
    match: '\\bcandles?\\b',
    exclude: '\\b(holders?|warmers?|lighters?|snuffers?|(?<!single |double |triple |\\d )wicks?|making|birthday|flameless|led|candlesticks?|lanterns?|bulbs?|book|spark plug|kit|supplies)\\b',
    query: 'candle',
    cat: 'Home Goods & Services',
    keep: ['beeswax', 'soy', 'unscented', 'taper', 'pillar', 'lavender', 'pine', 'vanilla', 'balsam'],
    label: 'Candles from worker-owned makers',
  },
  {
    match: '\\bhoney\\b',
    exclude: '\\b(mustard|dijon|bbq|barbecue|nut|nuts|bunches|graham|grahams|ham|roasted|honeydew|honeywell|honey can do|stinger|gels?|chews?|waffles?|cough|drops|lozenges?|lip balm|soap|shampoo|lotion|candle|book|dipper|granola|bars?|oats|cereal|crackers?|cheerios|yogurt|tea|bread|wheat|chicken|wings|sauce|dressing)\\b',
    query: 'honey',
    cat: 'Food & Drink',
    keep: ['raw', 'local', 'wildflower', 'clover', 'buckwheat', 'creamed', 'organic'],
    label: 'Honey from worker-owned shops',
  },
  {
    match: '\\b(jams?|jelly|jellies|preserves|fruit spread|marmalade)\\b',
    exclude: '\\b(pearl jam|traffic|paper|jelly ?beans?|jellyfish|petroleum|jelly roll|book|shoes?|sandals?|lubricant|session|cd|vinyl|lp|moon|gel|nails?|polish|manicure|stress|squish\\w*|squeez\\w*|fidget|sensory|toys?|slime|lips?|blush|tint|makeup|cleanser|moisturizer|mask|candles?|belly|trousers?|pants?|joggers?|leggings?|shorts?|jeans?|skirts?|dress(es)?|shirts?|tees?|hoodies?|sweatshirts?|sweaters?|jackets?|boots?|shoes?|sneakers?|sandals?)\\b',
    query: 'jam',
    cat: 'Food & Drink',
    keep: ['strawberry', 'raspberry', 'blueberry', 'peach', 'apricot', 'grape', 'orange', 'fig', 'cherry', 'blackberry'],
    label: 'Jams and preserves from worker-owned shops',
  },
  {
    match: '\\byarns?\\b',
    exclude: '\\b(swift|winder|bowl|storage|bag|needles?|hooks?|book|yarn dyed)\\b',
    query: 'yarn',
    keep: ['wool', 'merino', 'cotton', 'acrylic', 'alpaca', 'worsted', 'bulky', 'chunky', 'fingering', 'sock'],
    // Results have to be yarn: not fly-tying yarn, earrings, a glaze color
    // ("Momo in Yarn"), a class or a gift certificate
    cat: 'Home Goods & Services',
    only: '\\byarns?\\b',
    drop: '\\b(in yarn|bowl|shirt|tee|certificate|gift card|studs?|earrings?|intro to|class|hats?|socks?|antron)\\b',
    label: 'Yarn from worker-owned shops',
  },
  {
    match: '\\b(blankets?|afghans?)\\b',
    exclude: '\\b(electric|heated|emergency|mylar|space|horse|moving|fire|book|cookbook|dogs?|cats?|pets?|puppy)\\b',
    query: 'blanket',
    keep: ['wool', 'throw', 'baby', 'fleece', 'cotton', 'knit', 'quilt', 'sherpa', 'picnic'],
    label: 'Blankets from worker-owned shops',
  },
  {
    match: '\\b(mugs?|coffee cups?)\\b',
    exclude: '\\b(warmers?|tree|rack|holders?|stand|book|mugshot|cozy|press|smart|heated|temperature|ember|shaving|moscow mule)\\b',
    query: 'mug',
    keep: ['ceramic', 'stoneware', 'pottery', 'handmade', 'travel', 'enamel', 'camp'],
    label: 'Mugs from worker-owned shops',
  },
]

// Titles that only borrow the word: a color ("Chocolate Brown" boots, "Stout
// Brown"), a scent or ingredient (coffee scrub, tea tree shampoo), a cut
// ("tea length" dress) or something for the thing (beer can sleeves)
const WEAR = 'boots?|shoes?|sneakers?|sandals?|clogs?|heels|loafers?|slippers?|pants?|trousers?|leggings?|jeans?|shorts|skirts?|dress(es)?|gowns?|shirts?|tees?|hoodies?|sweatshirts?|sweaters?|cardigans?|jackets?|coats?|pajamas?|robes?|bras?|hats?|beanies?|purses?|handbags?|earrings?|necklaces?|bracelets?'
const BODY = 'soaps?|lotions?|scrubs?|shampoos?|conditioners?|body wash|(face|facial|sheet|clay|hair|lip|sleeping) masks?|masks?|serums?|cleansers?|toners?|moisturizers?|lip balms?|deodorants?|hair|essential oils?|tree oil|cocoa butter|perfume|cologne'
const HOME = 'can (coolers?|sleeves?|holders?)|cooler sleeves?|coolers?|koozies?|coasters?|signs?|posters?|wallpaper|curtains?|rugs?|pillows?|lamps?'
// Objects, pets, discs and brand names that borrow a food's name (Honey-Can-Do
// baskets, Stout trash bags, "Space Jam", an espresso-colored nightstand)
const THINGS = [
  '(trash|garbage|freezer|storage|tote) bags?|baskets?|hampers?|(phone|laptop) cases?|i?phones?|calendars?|puzzles?|games?|toys?|plush|figurines?|ornaments?|decor|stickers?|decals?|gift cards?|card holders?|costumes?|candles?|scented|wax melts?|flameless|led',
  'tables?|chairs?|stools?|desks?|nightstands?|dressers?|bookcases?|shel(f|ves)|cabinets?|sofas?|ottomans?|furniture|paint|stain|molds?|glasses|coolers?|openers?|holsters?|carriers?|dispensers?|labels?|towels?|sheets?|yarn',
  'drills?|saws?|sanders?|routers?|vinyl|lp|cds?|dvds?|blu ?ray|movie|soundtrack|dogs?|puppy|puppies|cats?|kittens?|pets?|air jordan|jordan \\d+|makeup|eyeshadow|palette|lipstick|mascara|nail polish|speakers?|bluetooth|headphones?|potato chips|cookies|organizers?|bins?|buckets?|room spray|sprays?|starter kit|sandwich(es)?|royal jelly|diffusers?|empty|fountains?|creamers?|chocolate sauce',
].join('|')
const notThese = (row, words) => { row.exclude = [row.exclude, `\\b(${words})\\b`].filter(Boolean).join('|') }
// Something for the thing, named right after it: soap dish, mug hooks,
// blanket ladder, t-shirt folding board
const FOR_IT = 'dish|brush|hooks?|ladder|stand|racks?|holders?|hangers?|board|fittings?|press|canisters?|dispensers?|making|makers?|warmers?|storage|organizers?|molds?|machines?|wrench|massager|cookbook|cutter|stirrers?|spoons?|scoops?|grinders?|labels?|box(es)? empty'
for (const row of SWAP_TYPES) {
  row.exclude = [row.exclude, `(${row.match}) (\\w+ )?(${FOR_IT})\\b`].filter(Boolean).join('|')
  if (/^(Hot chocolate|Coffee|Tea|Chocolate|Hot sauce|Spices|Beer|Honey|Jams)/.test(row.label)) notThese(row, [WEAR, BODY, HOME, THINGS].join('|'))
  if (/^(Candles|Blankets|Mugs)/.test(row.label)) notThese(row, WEAR + '|mug rugs?|coasters?')
}

const categoryMap = {
  amazonCategories: AMAZON_TO_SECTION,
  sections,
  skipDomains: [...skipDomains].sort(),
  purposeSkipDomains: [...purposeSkipDomains].sort(),
  // Shops whose results the extension never shows, on any kind of search:
  // Envirotek (thebesthead.com) sells cannabis vapes, pre-rolls and edibles
  blockStores: ['Envirotek Solutions, Inc.'],
  swapTypes: SWAP_TYPES,
}
// Changes whenever the content does: installed extensions drop saved results
// made with an older map (a new swap type then takes effect at once)
categoryMap.version = createHash('sha1').update(JSON.stringify(categoryMap)).digest('hex').slice(0, 12)

// Write to both extension bundle (fallback) and public/data (live, fetched by extension)
const outPaths = [
  resolve(root, 'extension/data/category-map.json'),
  resolve(root, 'public/data/category-map.json'),
]
for (const p of outPaths) {
  writeFileSync(p, JSON.stringify(categoryMap, null, 2))
}

const sizeKB = (Buffer.byteLength(JSON.stringify(categoryMap)) / 1024).toFixed(1)
console.log(`category-map.json: ${sizeKB} KB`)
for (const [slug, s] of Object.entries(sections)) {
  console.log(`  ${s.label}: ${s.count.toLocaleString()} products from ${s.storeCount} stores`)
}
console.log('Extension data build complete.')
