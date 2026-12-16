import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { SECTIONS, hasPopularPicks } from '../src/lib/categories.js'
import { PICK_GROUPS, picksTitle } from '../src/lib/picks.js'
import { brandTitle, brandDescription, BRANDS_TITLE, BRANDS_DESCRIPTION } from '../src/lib/brands.js'

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function dedupeByUrl(entries) {
  const seen = new Map()
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]
    if (!seen.has(e.url)) seen.set(e.url, e)
  }
  return entries.filter(e => seen.get(e.url) === e)
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

const routes = [
  {
    url: '/',
    title: 'Worker Owned | Shop co-op and employee-owned alternatives to Amazon',
    description: 'Search books, records, coffee, clothes, outdoor gear and more from worker cooperatives and employee-owned companies, all in one place.',
    canonical: 'https://www.workerowned.info/',
    ogImage: 'https://www.workerowned.info/og-marketplace.png',
    keywords: 'worker owned marketplace, shop worker owned, buy from cooperatives, worker cooperative online store, alternative to amazon, employee owned products',
  },
  {
    url: '/companies',
    title: 'All Worker Owned Companies | Worker Owned Marketplace',
    description: 'Browse all worker owned and employee-owned companies in the Worker Owned marketplace directory, sorted by category.',
    canonical: 'https://www.workerowned.info/companies',
    keywords: 'worker owned companies, worker cooperative directory, employee owned companies list, worker owned businesses',
  },
  {
    url: '/coffee',
    title: 'Worker Owned Coffee Shops in the US | Worker Owned Marketplace',
    description: 'Browse all worker owned coffee shops, cafes, and bakeries across the United States. Find cooperatively owned coffee near you.',
    canonical: 'https://www.workerowned.info/coffee',
    keywords: 'worker owned coffee shop, cooperative cafe, worker cooperative coffee, employee owned coffee shop, cooperative bakery near me',
  },
  {
    url: '/restaurants',
    title: 'Worker Owned Restaurants in the US | Worker Owned Marketplace',
    description: 'Browse all worker owned restaurants, brewpubs, and diners across the United States. Find cooperatively owned food near you.',
    canonical: 'https://www.workerowned.info/restaurants',
    keywords: 'worker owned restaurant, cooperative restaurant, worker cooperative diner, employee owned restaurant near me',
  },
  {
    url: '/bars',
    title: 'Worker Owned Bars & Breweries in the US | Worker Owned Marketplace',
    description: 'Browse all worker owned bars, brewpubs, and breweries across the United States. Find cooperatively owned bars near you.',
    canonical: 'https://www.workerowned.info/bars',
    keywords: 'worker owned bar, cooperative brewery, worker owned brewpub, cooperative taproom, employee owned brewery',
  },
  {
    url: '/grocery',
    title: 'Worker Owned Grocery Stores in the US | Worker Owned',
    description: 'Browse all worker owned grocery stores and food co-ops across the United States. Find cooperatively owned groceries near you.',
    canonical: 'https://www.workerowned.info/grocery',
    keywords: 'worker owned grocery, cooperative grocery store, worker cooperative food store, employee owned grocery near me',
  },
  {
    url: '/submit',
    title: 'Submit a Worker Owned Business | Worker Owned',
    description: 'Submit a worker owned business to the Worker Owned directory. Add your cooperative coffee shop, restaurant, or online store.',
    canonical: 'https://www.workerowned.info/submit',
    keywords: 'submit worker owned business, add cooperative to directory, list worker cooperative',
  },
  {
    url: '/coffee-tea',
    title: 'Worker Owned Coffee & Tea Online | Worker Owned Marketplace',
    description: 'Shop worker owned coffee roasters and tea brands online. Cooperatively owned coffee roasted and shipped direct to your door.',
    canonical: 'https://www.workerowned.info/coffee-tea',
  },
  {
    url: '/media-publishing',
    title: 'Worker Owned Media, News & Publishers Online | Worker Owned Marketplace',
    description: 'Read and support worker owned journalism, newsletters, podcasts, and book publishers. Independent media owned by the people who make it.',
    canonical: 'https://www.workerowned.info/media-publishing',
  },
  {
    url: '/food-pantry',
    title: 'Worker Owned Food, Beer & Pantry Goods Online | Worker Owned Marketplace',
    description: 'Shop worker owned food and drink online. Nut butters, pickles, chocolate, olive oil, pantry staples, and beer from employee-owned breweries.',
    canonical: 'https://www.workerowned.info/food-pantry',
  },
  {
    url: '/apparel',
    title: 'Worker Owned Clothing & Apparel Online | Worker Owned Marketplace',
    description: 'Shop worker owned clothing and apparel brands online. Cooperatively owned, USA-made, fair labor fashion.',
    canonical: 'https://www.workerowned.info/apparel',
  },
  {
    url: '/art-prints',
    title: 'Worker Owned Art Prints & Posters Online | Worker Owned Marketplace',
    description: 'Buy art prints and posters from worker owned artist cooperatives. Political, social movement, and activist art ships worldwide.',
    canonical: 'https://www.workerowned.info/art-prints',
  },
  {
    url: '/music',
    title: 'Worker Owned Music Platforms | Worker Owned Marketplace',
    description: 'Stream and buy music on cooperatively owned platforms. Worker owned Bandcamp alternatives where artists keep more.',
    canonical: 'https://www.workerowned.info/music',
  },
  {
    url: '/home-goods',
    title: 'Worker Owned Home Goods & Handmade Products Online | Worker Owned Marketplace',
    description: 'Shop worker owned home goods and handmade products online. Cooperatively made ceramics, textiles, candles, and more.',
    canonical: 'https://www.workerowned.info/home-goods',
  },
  {
    url: '/personal-care',
    title: 'Worker Owned Soap & Personal Care Online | Worker Owned Marketplace',
    description: 'Shop worker owned soaps and personal care products online. Cooperatively made with natural ingredients.',
    canonical: 'https://www.workerowned.info/personal-care',
  },
  {
    url: '/games',
    title: 'Worker Owned Board Games Online | Worker Owned Marketplace',
    description: 'Buy board games from worker owned cooperatives. Social justice and cooperative games made in the USA.',
    canonical: 'https://www.workerowned.info/games',
  },
  {
    url: '/books',
    title: 'Worker Owned Bookstores Online | Worker Owned Marketplace',
    description: 'Buy books from worker owned bookstores and publishing cooperatives. Independent, cooperatively owned alternatives to Amazon for books.',
    canonical: 'https://www.workerowned.info/books',
    keywords: 'worker owned bookstore, cooperative bookstore online, buy books not amazon, worker cooperative publisher',
  },
  {
    url: '/movies-tv',
    title: 'Movies & TV from Worker Owned Stores | Worker Owned Marketplace',
    description: 'Buy movies, Blu-rays, and DVDs from worker owned and employee owned stores. Physical media from cooperatively owned retailers.',
    canonical: 'https://www.workerowned.info/movies-tv',
    keywords: 'buy movies worker owned, blu-ray dvd employee owned store, physical media cooperative',
  },
  {
    url: '/sporting-goods',
    title: 'Worker Owned Sporting Goods & Outdoors | Worker Owned Marketplace',
    description: 'Shop sporting goods, bikes, and outdoor gear from worker owned and employee owned companies. Cooperatively owned bike shops and outfitters.',
    canonical: 'https://www.workerowned.info/sporting-goods',
    keywords: 'worker owned sporting goods, employee owned bike shop, cooperative outdoor gear, worker owned cycling',
  },
  {
    url: '/tech-software',
    title: 'Worker Owned Tech & Software | Worker Owned Marketplace',
    description: 'Worker owned technology companies, software co-ops, and platform cooperatives. Tech built by the people who make it.',
    canonical: 'https://www.workerowned.info/tech-software',
    keywords: 'worker owned tech, cooperative software, worker owned software company, platform cooperative, tech co-op',
  },
  // Category directory pages
  { url: '/coffee-tea/directory', title: 'Coffee & Tea Companies — Worker Owned Directory', description: 'Browse all worker and employee owned coffee and tea companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/coffee-tea/directory' },
  { url: '/media-publishing/directory', title: 'Media & Publishing Companies — Worker Owned Directory', description: 'Browse all worker and employee owned media and publishing companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/media-publishing/directory' },
  { url: '/food-pantry/directory', title: 'Food & Drink Companies — Worker Owned Directory', description: 'Browse all worker and employee owned food, drink and brewery companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/food-pantry/directory' },
  { url: '/apparel/directory', title: 'Apparel Companies — Worker Owned Directory', description: 'Browse all worker and employee owned clothing and apparel companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/apparel/directory' },
  { url: '/art-prints/directory', title: 'Art & Prints Companies — Worker Owned Directory', description: 'Browse all worker and employee owned art and print companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/art-prints/directory' },
  { url: '/books/directory', title: 'Book Companies — Worker Owned Directory', description: 'Browse all worker and employee owned bookstores and publishers. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/books/directory' },
  { url: '/movies-tv/directory', title: 'Movies & TV Companies — Worker Owned Directory', description: 'Browse all worker and employee owned movie and TV companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/movies-tv/directory' },
  { url: '/music/directory', title: 'Music Companies — Worker Owned Directory', description: 'Browse all worker and employee owned music companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/music/directory' },
  { url: '/home-goods/directory', title: 'Home Goods Companies — Worker Owned Directory', description: 'Browse all worker and employee owned home goods companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/home-goods/directory' },
  { url: '/personal-care/directory', title: 'Personal Care Companies — Worker Owned Directory', description: 'Browse all worker and employee owned personal care companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/personal-care/directory' },
  { url: '/games/directory', title: 'Games Companies — Worker Owned Directory', description: 'Browse all worker and employee owned game companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/games/directory' },
  { url: '/tech-software/directory', title: 'Tech & Software Companies — Worker Owned Directory', description: 'Browse all worker and employee owned tech and software companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/tech-software/directory' },
  { url: '/sporting-goods/directory', title: 'Sporting Goods Companies — Worker Owned Directory', description: 'Browse all worker and employee owned sporting goods companies. Directory of cooperatives and employee-owned businesses.', canonical: 'https://www.workerowned.info/sporting-goods/directory' },
  {
    url: '/privacy',
    title: 'Privacy | Worker Owned',
    description: 'What workerowned.info and the Worker Owned browser extension send and keep, and how to turn it off.',
    canonical: 'https://www.workerowned.info/privacy',
  },
  {
    url: '/guides/alternatives',
    title: 'Worker-Owned Alternatives to Amazon, Etsy & More | Worker Owned Marketplace',
    description: 'Skip Amazon and Etsy. Shop worker-owned and employee-owned stores for outdoor gear, music, books, shoes, pharmacy, groceries, and more. Every purchase supports worker ownership.',
    canonical: 'https://www.workerowned.info/guides/alternatives',
    keywords: 'worker owned alternative to amazon, cooperative alternative to etsy, worker owned online store, shop worker owned, ethical alternative to amazon',
  },
  {
    url: '/holiday-gifts',
    title: 'Holiday Gift Guide: Gifts from Worker-Owned Companies | Worker Owned Marketplace',
    description: 'Holiday gifts from worker-owned co-ops and employee-owned companies. Chocolate, coffee, vinyl, books, games, outdoor gear, cozy socks, handmade ornaments, and stocking stuffers.',
    canonical: 'https://www.workerowned.info/holiday-gifts',
    keywords: 'worker owned holiday gifts, cooperative gift guide, ethical christmas gifts, employee owned gifts, gifts that support workers, alternative to amazon christmas',
  },
  {
    url: '/guides/what-is-a-worker-cooperative',
    title: 'What Is a Worker Cooperative? | Worker Owned Marketplace',
    description: 'A worker cooperative is a business owned and governed by the people who work there. Learn how co-ops work, how they differ from traditional companies, and where to find them.',
    canonical: 'https://www.workerowned.info/guides/what-is-a-worker-cooperative',
    keywords: 'what is a worker cooperative, worker co-op definition, how do cooperatives work, worker owned business, cooperative vs corporation',
  },
  {
    url: '/guides/worker-owned-coffee/berkeley-ca',
    title: 'Worker-Owned Coffee Shops in Berkeley, CA | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Berkeley, CA. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/berkeley-ca',
    keywords: 'worker owned coffee shop berkeley, cooperative cafe berkeley, worker cooperative coffee berkeley ca',
  },
  {
    url: '/guides/worker-owned-coffee/san-francisco-ca',
    title: 'Worker-Owned Coffee Shops in San Francisco, CA | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in San Francisco, CA. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/san-francisco-ca',
    keywords: 'worker owned coffee shop san francisco, cooperative cafe sf, worker cooperative coffee san francisco',
  },
  {
    url: '/guides/worker-owned-coffee/baltimore-md',
    title: 'Worker-Owned Coffee Shops in Baltimore, MD | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Baltimore, MD. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/baltimore-md',
    keywords: 'worker owned coffee shop baltimore, cooperative cafe baltimore, worker cooperative coffee baltimore md',
  },
  {
    url: '/guides/worker-owned-coffee/oakland-ca',
    title: 'Worker-Owned Coffee Shops in Oakland, CA | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Oakland, CA. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/oakland-ca',
    keywords: 'worker owned coffee shop oakland, cooperative cafe oakland, worker cooperative coffee oakland ca',
  },
  {
    url: '/guides/worker-owned-coffee/minneapolis-mn',
    title: 'Worker-Owned Coffee Shops in Minneapolis, MN | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Minneapolis, MN. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/minneapolis-mn',
    keywords: 'worker owned coffee shop minneapolis, cooperative cafe minneapolis, worker cooperative coffee minneapolis mn',
  },
  {
    url: '/guides/worker-owned-coffee/portland-or',
    title: 'Worker-Owned Coffee Shops in Portland, OR | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Portland, OR. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/portland-or',
    keywords: 'worker owned coffee shop portland, cooperative cafe portland, worker cooperative coffee portland or',
  },
  {
    url: '/guides/worker-owned-coffee/spokane-wa',
    title: 'Worker-Owned Coffee Shops in Spokane, WA | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Spokane, WA. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/spokane-wa',
    keywords: 'worker owned coffee shop spokane, cooperative cafe spokane, worker cooperative coffee spokane wa',
  },
  {
    url: '/guides/worker-owned-coffee/brooklyn-ny',
    title: 'Worker-Owned Coffee Shops in Brooklyn, NY | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Brooklyn, NY. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/brooklyn-ny',
    keywords: 'worker owned coffee shop brooklyn, cooperative cafe brooklyn, worker cooperative coffee brooklyn ny',
  },
  {
    url: '/guides/worker-owned-coffee/seattle-wa',
    title: 'Worker-Owned Coffee Shops in Seattle, WA | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Seattle, WA. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/seattle-wa',
    keywords: 'worker owned coffee shop seattle, cooperative cafe seattle, worker cooperative coffee seattle wa',
  },
  {
    url: '/guides/worker-owned-coffee/washington-dc',
    title: 'Worker-Owned Coffee Shops in Washington, DC | Worker Owned',
    description: 'Find worker-owned coffee shops, cafes, and bakeries in Washington, DC. Support cooperatively owned businesses near you.',
    canonical: 'https://www.workerowned.info/guides/worker-owned-coffee/washington-dc',
    keywords: 'worker owned coffee shop dc, cooperative cafe washington dc, worker cooperative coffee washington dc',
  },
]

// Subcategory routes
const subcategoryRoutes = [
  { cat: 'apparel', sub: 'shoes', label: 'Shoes & Footwear', parent: 'Apparel' },
  { cat: 'apparel', sub: 'shirts', label: 'Shirts & Tops', parent: 'Apparel' },
  { cat: 'apparel', sub: 'pants', label: 'Pants & Bottoms', parent: 'Apparel' },
  { cat: 'apparel', sub: 'accessories', label: 'Hats & Accessories', parent: 'Apparel' },
  { cat: 'apparel', sub: 'outerwear', label: 'Jackets & Outerwear', parent: 'Apparel' },
  { cat: 'apparel', sub: 'dresses', label: 'Dresses & Skirts', parent: 'Apparel' },
  { cat: 'apparel', sub: 'swim-sleep', label: 'Swim, Sleep & Underwear', parent: 'Apparel' },
  { cat: 'home-goods', sub: 'jewelry', label: 'Jewelry', parent: 'Home Goods' },
  { cat: 'home-goods', sub: 'art', label: 'Art & Prints', parent: 'Home Goods' },
  { cat: 'home-goods', sub: 'woodworking', label: 'Woodworking', parent: 'Home Goods' },
  { cat: 'home-goods', sub: 'ceramics', label: 'Ceramics & Pottery', parent: 'Home Goods' },
  { cat: 'home-goods', sub: 'decor', label: 'Candles & Decor', parent: 'Home Goods' },
  { cat: 'home-goods', sub: 'paper', label: 'Paper Goods', parent: 'Home Goods' },
  { cat: 'food-pantry', sub: 'seeds', label: 'Seeds & Garden', parent: 'Food & Drink' },
  { cat: 'food-pantry', sub: 'cheese', label: 'Cheese & Dairy', parent: 'Food & Drink' },
  { cat: 'food-pantry', sub: 'meat', label: 'Meat & Butcher', parent: 'Food & Drink' },
  { cat: 'food-pantry', sub: 'chocolate', label: 'Chocolate & Sweets', parent: 'Food & Drink' },
  { cat: 'food-pantry', sub: 'pantry', label: 'Pantry Staples', parent: 'Food & Drink' },
  { cat: 'food-pantry', sub: 'beer', label: 'Beer', parent: 'Food & Drink' },
].map(s => ({
  url: `/${s.cat}/${s.sub}`,
  title: `${s.label} — Worker Owned ${s.parent} | Worker Owned Marketplace`,
  description: `Browse ${s.label.toLowerCase()} from worker owned businesses. Shop cooperatively made products.`,
  canonical: `https://www.workerowned.info/${s.cat}/${s.sub}`,
}))

routes.push(...subcategoryRoutes)

// Popular picks pages (titles match src/pages/PopularPicksPage.jsx)
routes.push(...SECTIONS.filter(s => hasPopularPicks(s.slug)).map(s => ({
  url: `/${s.slug}/popular`,
  title: `Popular Picks: ${s.label} | Worker Owned Marketplace`,
  description: `Popular ${s.label.toLowerCase()} picks from worker cooperatives and employee-owned companies.`,
  canonical: `https://www.workerowned.info/${s.slug}/popular`,
})))

// Homepage pick groups
routes.push(...PICK_GROUPS.map(g => ({
  url: `/picks/${g.slug}`,
  title: picksTitle(g),
  description: g.description,
  canonical: `https://www.workerowned.info/picks/${g.slug}`,
})))

// Dynamically generate store routes from marketplace.json
const marketplaceData = JSON.parse(readFileSync(resolve(root, 'src/data/marketplace.json'), 'utf-8'))
const allStores = dedupeByUrl(marketplaceData)
const storeRoutes = allStores.map(s => {
  const slug = slugify(s.name)
  const url = `/store/${slug}`
  const title = `${s.name} — ${s.ownership_type || 'Worker Owned'} | Worker Owned`
  const description = s.notes
    ? (s.notes.length <= 155 ? s.notes : s.notes.substring(0, 155).replace(/\s+\S*$/, '...'))
    : `Shop ${s.name}, a ${s.ownership_type || 'worker owned business'} selling ${s.category || s.site_section}.`
  const keywords = `${s.name}, worker owned ${(s.site_section || s.category || '').toLowerCase()}, ${s.ownership_type || 'worker cooperative'}, buy from cooperatives`
  return {
    url,
    title,
    description,
    canonical: `https://www.workerowned.info${url}`,
    keywords,
  }
})

routes.push(...storeRoutes)

// Brand pages carry their products in the HTML (pageData), so search engines see them
const brandIndex = JSON.parse(readFileSync(resolve(root, 'public/data/brands/index.json'), 'utf-8'))
routes.push({ url: '/brands', title: BRANDS_TITLE, description: BRANDS_DESCRIPTION, canonical: 'https://www.workerowned.info/brands', pageData: brandIndex })
for (const b of brandIndex) {
  const data = JSON.parse(readFileSync(resolve(root, `public/data/brands/${b.slug}.json`), 'utf-8'))
  routes.push({
    url: `/brand/${b.slug}`,
    title: brandTitle(data),
    description: brandDescription(data),
    canonical: `https://www.workerowned.info/brand/${b.slug}`,
    keywords: `${b.name} employee owned, buy ${b.name} not amazon, ${b.name} without amazon, worker owned ${b.name}`,
    pageData: data,
  })
}

// Build SSR bundle
await build({
  root,
  plugins: [react()],
  build: {
    ssr: 'src/entry-server.jsx',
    outDir: 'dist/server',
  },
})

// Load SSR render function
const { render } = await import(resolve(root, 'dist/server/entry-server.js'))
const template = readFileSync(resolve(root, 'dist/index.html'), 'utf-8')

function escMeta(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}

// Store and category pages: their first page of products goes into the HTML
// too (the pages read it back with getPageData), so search engines see them.
const readData = rel => {
  const f = resolve(root, 'public/data', rel)
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf-8')) : null
}
function firstPageData(url) {
  let m = url.match(/^\/store\/([^/]+)$/)
  if (m) {
    const index = readData(`stores/${m[1]}.json`)
    const page = index?.totalPages ? readData(`stores/${m[1]}/all-1.json`) : null
    return index && page ? { path: url, data: { index, page } } : null
  }
  m = url.match(/^\/([a-z-]+)(?:\/([a-z0-9-]+))?$/)
  if (m && m[2] !== 'directory' && m[2] !== 'popular') {
    const index = readData(`browse/${m[1]}.json`)
    const page = index ? readData(`browse/${m[1]}/${m[2] || 'page'}-1.json`) : null
    return index && page ? { path: url, data: { index, page } } : null
  }
  return null
}

for (const route of routes) {
  const pageData = route.pageData ? { path: route.url, data: route.pageData } : firstPageData(route.url)
  const appHtml = render(route.url, pageData)
  const outDir = resolve(root, `dist${route.url}`)
  const title = escMeta(route.title)
  const description = escMeta(route.description)

  let html = template
    .replace('<div id="root"><!--app-html--></div>', `<div id="root" data-path="${escMeta(route.url)}">${appHtml}</div>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${description}"`)
    .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${route.canonical}"`)
    .replace(/(<meta property="og:url" content=")[^"]*"/, `$1${route.canonical}"`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${title}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${description}"`)
    .replace(/(<meta name="twitter:title" content=")[^"]*"/, `$1${title}"`)
    .replace(/(<meta name="twitter:description" content=")[^"]*"/, `$1${description}"`)

  if (pageData) {
    // Same data for hydration; < escaped so product text can't close the script
    html = html.replace('</body>', `<script>window.__PAGE_DATA__=${JSON.stringify(pageData).replace(/</g, '\\u003c')}</script></body>`)
  }

  if (route.keywords) {
    html = html.replace(/(<meta name="keywords" content=")[^"]*"/, `$1${escMeta(route.keywords)}"`)
  }

  // Per-page preview image from scripts/build-og-images.mjs, when one was made.
  const ogKey = route.url === '/' ? 'home' : route.url.slice(1).replace(/\//g, '-')
  if (existsSync(resolve(root, `public/og/${ogKey}.jpg`))) {
    route.ogImage = `https://www.workerowned.info/og/${ogKey}.jpg`
  }

  if (route.ogImage) {
    html = html
      .replace(/(<meta property="og:image" content=")[^"]*"/, `$1${route.ogImage}"`)
      .replace(/(<meta name="twitter:image" content=")[^"]*"/, `$1${route.ogImage}"`)
      .replace(/(<meta name="twitter:card" content=")[^"]*"/, `$1summary_large_image"`)
  }

  mkdirSync(outDir, { recursive: true })
  writeFileSync(resolve(outDir, 'index.html'), html)
  console.log(`Prerendered ${route.url}`)
}

// Sitemap = every prerendered page, so new pages are listed without hand edits
const sitemapUrls = [...new Set(routes.map(r => r.canonical).filter(Boolean))]
writeFileSync(resolve(root, 'dist/sitemap.txt'), sitemapUrls.join('\n') + '\n')
writeFileSync(resolve(root, 'dist/sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + sitemapUrls.map(u => `  <url><loc>${escMeta(u)}</loc></url>`).join('\n') + '\n</urlset>\n')
console.log(`Sitemap: ${sitemapUrls.length} URLs`)

// Clean up SSR build
rmSync(resolve(root, 'dist/server'), { recursive: true, force: true })
console.log('Prerender complete.')
