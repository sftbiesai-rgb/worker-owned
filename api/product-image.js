// Fresh product photo for a Shopify product page: /api/product-image?url=<product url>
// Stores re-upload photos under new file names and Shopify deletes the old
// files, so image URLs saved at scrape time go 404. When a product image
// fails to load, ProductImage asks here: we read the product's current photo
// from the store's own <product>.json and redirect to it. Only stores in the
// directory are fetched. Answers are cached at Vercel's edge for a day.
import { readFileSync } from 'fs'
import { join } from 'path'

const marketplace = JSON.parse(readFileSync(join(process.cwd(), 'src/data/marketplace.json'), 'utf8'))

// Directory domains, without "www." / "shop." style prefixes
const base = (host) => host.replace(/^(www|shop|store)\./, '')
const ALLOWED = new Set(marketplace.flatMap(e => {
  try { return [base(new URL(e.url).hostname)] } catch { return [] }
}))

export default async function handler(req, res) {
  let page
  try { page = new URL(String(req.query.url || '')) } catch { return res.status(400).end() }
  const handle = page.pathname.match(/\/products\/([^/?#]+)/)?.[1]
  if (page.protocol !== 'https:' || !handle || !ALLOWED.has(base(page.hostname))) return res.status(404).end()

  try {
    const r = await fetch(`${page.origin}/products/${encodeURIComponent(handle)}.json`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (workerowned.info)' },
      signal: AbortSignal.timeout(6000),
    })
    // Non-Shopify stores with /products/ URLs (Landry's) answer 200 with a web
    // page instead of JSON: that means no fresh photo (404), not an error.
    const isJson = /json/i.test(r.headers.get('content-type') || '')
    const src = r.ok && isJson ? (await r.json())?.product?.images?.[0]?.src : null
    if (!src || !/^https:\/\//.test(src)) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600')
      return res.status(404).end()
    }
    const img = new URL(src)
    if (img.hostname === 'cdn.shopify.com') img.searchParams.set('width', '300')
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
    return res.redirect(302, img.toString())
  } catch {
    return res.status(502).end()
  }
}
