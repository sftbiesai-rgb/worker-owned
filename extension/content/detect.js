// Runs on every page. Looks for signs that the page is a single product
// (schema.org Product data, which nearly every store publishes for Google
// Shopping, or og:type=product). Pages without those signals are left alone
// and nothing is sent anywhere. When a product is found, its name, brand,
// price and categories go to the service worker, which looks for the same
// item (or the same kind of thing) at worker-owned shops.

(function () {
  if (window.top !== window) return

  const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : [v])
  const text = (v) => (typeof v === 'string' ? v.trim() : v && typeof v === 'object' ? text(v.name) : '')
  const isType = (node, t) => asArray(node && node['@type']).some(x => String(x).toLowerCase() === t)

  // --- schema.org JSON-LD ---
  function walk(node, found) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(n => walk(n, found)); return }
    if (isType(node, 'product') || isType(node, 'productgroup')) found.products.push(node)
    if (isType(node, 'breadcrumblist')) found.crumbs.push(node)
    for (const k of ['@graph', 'mainEntity']) {
      if (node[k]) walk(node[k], found)
    }
  }

  function fromJsonLd() {
    const found = { products: [], crumbs: [] }
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { walk(JSON.parse(s.textContent), found) } catch { /* bad JSON on the page */ }
    }
    // A product listing page has many Products; only act on a single one
    const names = new Set(found.products.map(p => text(p.name)).filter(Boolean))
    // ...except one ProductGroup listed with a Product per color (patagonia.com):
    // that's one product
    const groups = found.products.filter(p => isType(p, 'productgroup') && text(p.name))
    let p
    if (names.size === 1) p = found.products.find(x => text(x.name))
    else if (groups.length === 1) p = groups[0]
    else return null
    const offer = asArray(p.offers)[0] || asArray((found.products.find(x => x.offers) || {}).offers)[0] || {}
    const categories = []
    for (const c of found.crumbs) {
      for (const el of asArray(c.itemListElement)) {
        const n = text(el.name) || text(el.item)
        if (n) categories.push(n)
      }
    }
    if (p.category) categories.push(...asArray(p.category).map(text).filter(Boolean))
    return {
      key: p.sku || p.productID || p.gtin13 || p.gtin12 || p.mpn || null,
      title: text(p.name),
      brand: text(p.brand) || text(p.manufacturer),
      price: offer.price || (offer.priceSpecification && offer.priceSpecification.price) || null,
      categories,
    }
  }

  // --- microdata ---
  function fromMicrodata() {
    const items = document.querySelectorAll('[itemtype*="schema.org/Product" i]')
    if (items.length !== 1) return null
    const root = items[0]
    const prop = (name) => {
      const el = root.querySelector(`[itemprop="${name}"]`)
      if (!el) return ''
      return (el.getAttribute('content') || el.textContent || '').trim()
    }
    const title = prop('name')
    if (!title) return null
    return { key: prop('sku') || null, title, brand: prop('brand'), price: prop('price') || null, categories: [] }
  }

  // --- Open Graph ---
  function fromOpenGraph() {
    const meta = (p) => {
      const el = document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)
      return el ? (el.getAttribute('content') || '').trim() : ''
    }
    if (!/product/i.test(meta('og:type'))) return null
    const site = meta('og:site_name')
    let title = meta('og:title')
    if (site) title = title.replace(new RegExp('\\s*[-|:]\\s*' + site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i'), '')
    title = title.replace(/\s*[-|]\s*[\w.]+\.(com|net|org|co)\s*$/i, '')
    if (!title) return null
    return {
      key: meta('product:retailer_item_id') || null,
      title,
      brand: meta('product:brand') || meta('og:brand'),
      price: meta('product:price:amount') || meta('og:price:amount') || null,
      categories: meta('product:category') ? [meta('product:category')] : [],
    }
  }

  function extract() {
    const amazon = globalThis.__woAmazon
    // source: which reader found it (shown in the test log)
    const tag = (p, source) => (p ? { ...p, source } : null)
    if (amazon && amazon.matches(location.hostname)) return tag(amazon.extract(), 'amazon')
    const site = (globalThis.__woSites || []).find(s => s.matches(location.hostname))
    if (site && /google\./.test(location.hostname)) return tag(site.extract(), 'site')
    return tag(site && site.extract(), 'site') || tag(fromJsonLd(), 'jsonld') || tag(fromMicrodata(), 'microdata') || tag(fromOpenGraph(), 'opengraph')
  }

  let lastSent = null
  function check() {
    if (off) return
    let product = null
    try { product = extract() } catch { /* page did something odd */ }
    // Error pages that still carry product markup ("Product not found")
    if (product && /^(product |page )?not found|^404\b|^sorry|unavailable$|^(we )?(couldn|can|could ?no|can ?no).{0,2}t find (this|that|the|your) (page|item|product)/i.test(product.title.trim())) product = null
    if (!product || !product.title) {
      if (lastSent) {
        lastSent = null
        chrome.runtime.sendMessage({ action: 'clearProduct' }).catch(() => {})
      }
      return
    }
    // SPA stores can keep a stale sku in the page while the title changes, so
    // the path + title decide whether this is a new product.
    const sig = location.pathname + '|' + product.title
    if (sig === lastSent) return
    lastSent = sig
    send(product)
  }

  // force: the person clicked the icon to check this page (works even with
  // automatic checking turned off)
  function send(product, force = false) {
    chrome.runtime.sendMessage({
      force,
      action: 'checkProduct',
      site: location.hostname.replace(/^www\./, ''),
      key: location.hostname + ':' + (product.key || location.pathname),
      title: product.title.slice(0, 300),
      brand: (product.brand || '').slice(0, 100),
      price: product.price ? String(product.price) : null,
      categories: (product.categories || []).slice(0, 8),
      source: product.source || null,
    }).catch(() => {})
  }

  // Debug mode: log what the extension decided (see service-worker.js)
  let debug = false

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (debug && msg.action === 'woResult') console.log('[workerowned] ' + JSON.stringify(msg.info))
    // The popup asks for a check of this page (no result yet, or checking is off)
    if (msg.action === 'woCheckNow' && !off) {
      let product = null
      try { product = extract() } catch { /* page did something odd */ }
      if (product?.title) {
        lastSent = location.pathname + '|' + product.title
        send(product, true)
      }
      sendResponse({ found: !!product?.title })
    }
  })
  // Off mode: the page isn't looked at at all. Starts (or stops) when the
  // mode changes, without reloading the page.
  let off = true
  let started = false
  const resolveMode = (st) => ['on', 'silent', 'off'].includes(st.mode) ? st.mode : !st.enabled ? 'off' : !st.animate ? 'silent' : 'on'
  chrome.storage.sync.get({ mode: null, enabled: true, animate: true }).then(st => {
    off = resolveMode(st) === 'off'
    if (!off) start()
  }).catch(() => { off = false; start() })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes.mode) return
    off = changes.mode.newValue === 'off'
    if (off) lastSent = null
    else if (!started) start()
    else check()
  })

  function start() {
    started = true
    // Debug mode: log decisions to the page console (unpacked installs, or
    // chrome.storage.local debug = true). Web Store installs stay quiet.
    chrome.storage.local.get('debug').then(d => { debug = debug || !!d.debug }).catch(() => {})
    chrome.runtime.sendMessage({ action: 'isDev' }).then(dev => { debug = debug || !!dev }).catch(() => {})
    // Product-looking URL but no product found: worth knowing when testing
    // (logged only by unpacked installs; see service-worker.js)
    const PRODUCT_URL = /\/(dp|gp\/product|ip|p|product|products|item|listing)\//i
    // Only on pages that sell something: an Instagram post or a blog article
    // can have the same kind of address.
    const sells = () => /(^|\.)(amazon|walmart)\./.test(location.hostname) ||
      [...document.querySelectorAll('button, [role="button"], input[type="submit"], a')].some(b =>
        /^\s*(add to (cart|bag|basket|trolley)|buy (it )?now)\b/i.test(b.value || b.getAttribute('aria-label') || b.textContent || ''))
    setTimeout(() => {
      if (off || lastSent) return
      if (debug) console.log('[workerowned] ' + JSON.stringify({ outcome: 'no-product' }))
      if (PRODUCT_URL.test(location.pathname) && sells()) chrome.runtime.sendMessage({ action: 'noProduct', title: document.title.slice(0, 200) }).catch(() => {})
    }, 4000)

    // Once at idle, once more for stores that add product data late, then on
    // client-side navigation (watch the URL)
    check()
    setTimeout(check, 1500)
    let href = location.href
    setInterval(() => {
      if (location.href === href) return
      href = location.href
      setTimeout(check, 300)
      setTimeout(check, 1200)
      setTimeout(check, 2500)
    }, 400)
  }
})()
