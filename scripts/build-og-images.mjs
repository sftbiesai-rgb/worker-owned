#!/usr/bin/env node
/**
 * build-og-images.mjs
 * Makes the link-preview image (og:image) Facebook, Bluesky, iMessage etc.
 * show when a page is shared: 1200x630, the page's name on the left and a
 * grid of its products on the right. Written to public/og/<key>.jpg, where
 * key is the page path with slashes as dashes ("home", "books",
 * "store-bull-moose", "holiday-gifts"). prerender.mjs points each page's
 * og:image at its file when one exists, else at the generic logo card.
 *
 * Uses the local Chrome via puppeteer-core, so run it on a Mac, not in the
 * Vercel build. Rerun after big product changes (new store, new scrape).
 *
 *   node scripts/build-og-images.mjs            # all pages
 *   node scripts/build-og-images.mjs store-pm-press books   # just these keys
 */

import puppeteer from 'puppeteer-core'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { SECTIONS } from '../src/lib/categories.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(root, 'public/og')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const TILES = 6
const only = new Set(process.argv.slice(2))

const json = p => JSON.parse(readFileSync(resolve(root, p), 'utf8'))
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const logo = `data:image/png;base64,${readFileSync(resolve(root, 'public/logo-marketplace.png')).toString('base64')}`

// One product per store first, so a category card isn't six Bull Moose records.
function pickImages(products, n = TILES * 3) {
  const withImg = products.filter(p => p.image && /^https?:/.test(p.image))
  const seen = new Set(), first = [], rest = []
  for (const p of withImg) (seen.has(p.store_name) ? rest : (seen.add(p.store_name), first)).push(p)
  return [...first, ...rest].slice(0, n).map(p => p.image)
}

function storeProducts(slug) {
  const f = resolve(root, `public/data/stores/${slug}.json`)
  if (!existsSync(f)) return []
  const d = json(`public/data/stores/${slug}.json`)
  if (Array.isArray(d.products)) return d.products
  const page = resolve(root, `public/data/stores/${slug}/all-1.json`)
  return existsSync(page) ? JSON.parse(readFileSync(page, 'utf8')).products || [] : []
}

function cards() {
  const list = []
  const featured = json('public/data/featured.json')
  list.push({ key: 'home', heading: 'Shop worker-owned', sub: 'Co-op and employee-owned alternatives to Amazon', images: pickImages(featured) })
  list.push({ key: 'guides-alternatives', heading: 'Worker-owned alternatives', sub: 'to Amazon, Etsy, Spotify, Audible and more', images: pickImages([...featured].reverse()) })
  const gifts = json('src/data/gift-guide.json').flatMap(s => s.products || [])
  list.push({ key: 'holiday-gifts', heading: 'Holiday gifts', sub: 'from worker-owned co-ops and employee-owned companies', images: pickImages(gifts) })

  const byCat = json('public/data/featured-categories.json')
  for (const s of SECTIONS) {
    const items = byCat[s.slug] || []
    if (items.length) list.push({ key: s.slug, heading: `Worker-owned ${s.label}`, sub: 'From co-ops and employee-owned stores', images: pickImages(items) })
  }

  const seen = new Set()
  for (const st of json('src/data/marketplace.json')) {
    const slug = slugify(st.name)
    if (seen.has(slug)) continue
    seen.add(slug)
    const images = storeProducts(slug).filter(p => p.image && /^https?:/.test(p.image)).slice(0, TILES * 3).map(p => p.image)
    if (images.length >= 4) list.push({ key: `store-${slug}`, heading: st.name, sub: st.ownership_type || 'worker-owned', images })
  }
  return only.size ? list.filter(c => only.has(c.key)) : list
}

function html(card) {
  const size = card.heading.length > 34 ? 52 : card.heading.length > 22 ? 62 : 72
  return `<!DOCTYPE html><html><head><style>
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;background:#fff;display:flex;overflow:hidden}
  .left{width:540px;padding:56px 48px;display:flex;flex-direction:column;justify-content:space-between;border-right:10px solid #d32f2f}
  .brand{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:700;color:#2f5aa8}
  .brand img{width:64px;height:64px}
  h1{font-size:${size}px;line-height:1.05;color:#111;font-weight:800;letter-spacing:-1px}
  .sub{margin-top:18px;font-size:30px;line-height:1.25;color:#444}
  .url{font-size:26px;color:#d32f2f;font-weight:700}
  .grid{flex:1;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,1fr);gap:12px;padding:24px;background:#f3f4f6}
  .tile{background:#fff;border-radius:10px;display:flex;align-items:center;justify-content:center;overflow:hidden}
  .tile img{width:90%;height:90%;object-fit:contain}
  </style></head><body>
  <div class="left">
    <div class="brand"><img src="${logo}">Worker Owned</div>
    <div><h1>${esc(card.heading)}</h1><div class="sub">${esc(card.sub)}</div></div>
    <div class="url">workerowned.info</div>
  </div>
  <div class="grid" id="grid"></div>
  <script>
    // Try candidates until six load; broken or tiny images are skipped.
    window.fill = async (urls, n) => {
      const ok = []
      await Promise.all(urls.map(u => new Promise(res => {
        const im = new Image(); im.referrerPolicy = 'no-referrer'
        const t = setTimeout(res, 8000)
        im.onload = () => { clearTimeout(t); if (im.naturalWidth >= 80) ok.push(u); res() }
        im.onerror = () => { clearTimeout(t); res() }
        im.src = u
      })))
      const keep = urls.filter(u => ok.includes(u)).slice(0, n)
      document.getElementById('grid').innerHTML = keep.map(u => '<div class="tile"><img referrerpolicy="no-referrer" src="' + u + '"></div>').join('')
      await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r })))
      return keep.length
    }
  </script></body></html>`
}

const list = cards()
console.log(`${list.length} preview images to build`)
mkdirSync(OUT, { recursive: true })
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
const page = await browser.newPage()
await page.setViewport({ width: 1200, height: 630 })
let made = 0, skipped = 0
for (const card of list) {
  await page.setContent(html(card), { waitUntil: 'domcontentloaded' })
  const n = await page.evaluate((u, k) => window.fill(u, k), card.images, TILES)
  if (n < 4) { skipped++; console.log(`  skip ${card.key}: only ${n} images loaded`); continue }
  writeFileSync(resolve(OUT, `${card.key}.jpg`), await page.screenshot({ type: 'jpeg', quality: 80 }))
  made++
  if (made % 20 === 0) console.log(`  ${made} done`)
}
await browser.close()
console.log(`Built ${made}, skipped ${skipped}`)
