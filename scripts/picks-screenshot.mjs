#!/usr/bin/env node
// Screenshot chosen picks as they look on the live /picks pages (like the Pilsen post image).
// Usage: node scripts/picks-screenshot.mjs out.jpg <product url or id> [...]
// Rows are cloned from /picks/hits, staff, cool and movement, in the order given.
import puppeteer from 'puppeteer-core'
import fs from 'fs'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const [out, ...want] = process.argv.slice(2)
const featured = JSON.parse(fs.readFileSync('public/data/featured.json', 'utf8'))
const urls = want.map(w => (featured.find(p => p.id === w || p.url === w) || {}).url || w)
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' })
const page = await browser.newPage()
await page.setViewport({ width: 420, height: 900, deviceScaleFactor: 2 })
const rows = {}
for (const g of ['hits', 'staff', 'cool', 'movement']) {
  await page.goto(`https://www.workerowned.info/picks/${g}`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('main a[target="_blank"]', { timeout: 20000 })
  Object.assign(rows, await page.evaluate(urls => {
    const found = {}
    for (const u of urls) {
      const a = [...document.querySelectorAll('main a[target="_blank"]')].find(a => a.href === u || a.href === u + '/' )
      if (a) found[u] = a.closest('.grid').outerHTML
    }
    return found
  }, urls))
}
const missing = urls.filter(u => !rows[u])
if (missing.length) { console.error('Not found on picks pages:', missing); process.exit(1) }
await page.evaluate(html => {
  document.body.innerHTML = `<div id="shot" style="background:#fff;padding:20px 22px;width:400px">${html}</div>`
  document.body.style.background = '#fff'
  const shot = document.getElementById('shot')
  shot.querySelectorAll('a[href^="/"]:not([href^="/store"])').forEach(a => a.remove()) // drop "More ..." links
  shot.querySelectorAll(':scope > .grid').forEach((r, i, all) => {
    r.style.padding = i ? '16px 0' : '0 0 16px'
    if (i < all.length - 1) r.style.borderBottom = '1px solid #e5e7eb'
  })
  shot.querySelectorAll('img').forEach(i => { i.loading = 'eager' })
}, urls.map(u => rows[u]).join(''))
await page.waitForFunction(() => [...document.querySelectorAll('#shot img')].every(i => i.complete && i.naturalWidth > 0), { timeout: 20000 }).catch(() => console.error('some images did not load'))
const el = await page.$('#shot')
await el.screenshot({ path: out, type: 'jpeg', quality: 90 })
await browser.close()
console.log('saved', out)
