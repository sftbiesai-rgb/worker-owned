// Runs on every page. Looks for signs that the page is a single product
// (schema.org Product data, which nearly every store publishes for Google
// Shopping, or og:type=product). Pages without those signals are left alone
// and nothing is sent anywhere. When a product is found, its name, brand,
// price and categories go to the service worker, which looks for the same
// item (or the same kind of thing) at worker-owned shops.

(function () {
  if (window.top !== window) return

  // Updating or reloading the extension leaves this copy running in pages that
  // were already open, cut off from the new one. It stops for good then.
  let ticker = null
  function cutOff() {
    if (chrome.runtime?.id) return false
    off = true
    reading = false
    clearTimeout(timer)
    clearInterval(ticker)
    return true
  }
  // Every message to the service worker goes through here
  function tell(message) {
    if (cutOff()) return Promise.resolve()
    try { return chrome.runtime.sendMessage(message) } catch { return Promise.resolve() }
  }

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
    else p = ownProduct(found.products)
    if (!p) return null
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
      // A book's "brand" is often its publisher (bookshop.org): who wrote it
      // is what finds it
      brand: (isType(p, 'book') && text(asArray(p.author)[0])) || text(p.brand) || text(p.manufacturer),
      price: offer.price || (offer.priceSpecification && offer.priceSpecification.price) || null,
      priced: Object.keys(offer).length > 0,
      categories,
    }
  }

  // Some product pages also list the related ones as Products (zappos.com):
  // this page's own is the one with this page's address
  function ownProduct(products) {
    if (!isItemPage()) return null
    const pathOf = (u) => { try { return new URL(u, location.href).pathname.replace(/\/$/, '') } catch { return null } }
    const here = location.pathname.replace(/\/$/, '')
    const own = products.filter(p => text(p.name) && [p.url, p['@id'], ...asArray(p.offers).map(o => o?.url)].some(u => typeof u === 'string' && u && pathOf(u) === here))
    return new Set(own.map(p => text(p.name))).size === 1 ? own[0] : null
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
  // Target names the brand only in a "Shop all Owala" link by the title. (For
  // a book or a record that's the publisher, which would only mislead)
  function brandLink(title) {
    if (/\b(paperback|hardcover|board book|vinyl|lp|cd|dvd|blu-?ray)\b/i.test(title)) return ''
    const el = document.querySelector('a[data-test="shopAllBrandLink"]')
    return el ? ((el.textContent || '').trim().match(/^shop all (.{2,60})$/i)?.[1] || '') : ''
  }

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
      brand: meta('product:brand') || meta('og:brand') || brandLink(title),
      price: meta('product:price:amount') || meta('og:price:amount') || null,
      categories: meta('product:category') ? [meta('product:category')] : [],
    }
  }

  // --- the page itself ---
  // Some big stores publish no product data at all (wayfair.com, newegg.com).
  // A product's kind of address, one main heading that the page's title
  // repeats, and a button to buy it are enough to go by.
  function fromHeading() {
    if (document.readyState === 'loading' || !isItemPage()) return null
    const heads = [...new Set([...document.querySelectorAll('h1')].map(h => h.textContent.trim().replace(/\s+/g, ' ')).filter(Boolean))]
    if (heads.length !== 1) return null
    const words = (s) => String(s).toLowerCase().match(/[a-z0-9]{2,}/g) || []
    const name = words(heads[0]), said = new Set(words(document.title))
    if (name.length < 2 || name.filter(w => said.has(w)).length < name.length / 2 || !sells()) return null
    const found = { products: [], crumbs: [] }
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { walk(JSON.parse(s.textContent), found) } catch { /* bad JSON on the page */ }
    }
    const categories = found.crumbs.flatMap(c => asArray(c.itemListElement)).map(el => text(el.name) || text(el.item)).filter(n => n && n !== heads[0])
    return { key: null, title: heads[0], brand: '', price: null, categories }
  }

  function extract() {
    const amazon = globalThis.__woAmazon
    // source: which reader found it (shown in the test log)
    const tag = (p, source) => (p ? { ...p, source } : null)
    if (amazon && amazon.matches(location.hostname)) return tag(amazon.extract(), 'amazon')
    const site = (globalThis.__woSites || []).find(s => s.matches(location.hostname))
    if (site && /google\./.test(location.hostname)) return tag(site.extract(), 'site')
    return tag(site && site.extract(), 'site') || tag(fromJsonLd(), 'jsonld') || tag(fromMicrodata(), 'microdata') || tag(fromOpenGraph(), 'opengraph') || tag(fromHeading(), 'heading')
  }

  // Checkout, cart, order and account pages are never looked at (and never
  // logged), whatever their address looks like. Same list in service-worker.js.
  const PRIVATE_PATH = /\/(checkout|cart|basket|orders?|order-history|your-orders|your-account|account|myaccount|payments?|sign-?in|log-?in)(\/|\.|$)|\/gp\/(cart|buy|css)\//i
  const PRIVATE_HOST = /^(checkout|pay|payments?|accounts?|login|signin)\./i
  const isPrivate = () => PRIVATE_HOST.test(location.hostname) || PRIVATE_PATH.test(location.pathname)

  const amazonProduct = () => {
    const a = globalThis.__woAmazon
    return a && a.matches(location.hostname) ? a.productId() : null
  }

  // Review, health and housing sites mark up places and services as products
  // for the stars in Google. What people look up there is their own business.
  const NOT_SHOPS = /(^|\.)(yelp|tripadvisor|angi|thumbtack|healthgrades|zocdoc|webmd|psychologytoday|care|indeed|glassdoor|zillow|redfin|realtor|trulia|apartments|airbnb|vrbo|booking|hotels|expedia|opentable|avvo|trustpilot)\.[a-z.]+$/
  // A doctor's, dentist's or lawyer's own site: its address or its schema.org
  // type says so
  const PRACTICE_HOST = /(surgery|surgeons?|surgical|dental|dentists?|dentistry|orthodontics?|clinic|medspa|dermatology|healthcare|hospital|attorneys?|lawfirm|therapist|counseling)\b/i
  const PRACTICE_TYPE = /"@type"\s*:\s*(\[[^\]]*)?"(https?:\/\/schema\.org\/)?(Physician|Dentist|Hospital|Medical(Clinic|Business|Organization|Procedure|Therapy|Condition|WebPage)|SurgicalProcedure|PlasticSurgery|LegalService|Attorney|LodgingBusiness|Hotel|VacationRental|RealEstateListing|RealEstateAgent)"/
  const isPractice = () => PRACTICE_HOST.test(location.hostname) ||
    [...document.querySelectorAll('script[type="application/ld+json"]')].some(s => PRACTICE_TYPE.test(s.textContent))
  // Not anyone else's business: never read, never logged
  const isPersonal = () => isPrivate() || NOT_SHOPS.test(location.hostname) || (isPractice() && !sells())

  // A category, search or help page ("/c/tops", "/collections/necklaces")
  // that some shops mark up like a product
  const LISTING_PATH = /\/(c|s|cat|category|categories|search|content|help)(\/|$)|\/collections?\/[^/]+\/?$|^\/$/i
  const ITEM_PATH = /\/(p|dp|ip|pd|products?|item|listing)\//i
  const isListing = () => LISTING_PATH.test(location.pathname) && !ITEM_PATH.test(location.pathname)

  // An address only a single product has. Newegg's lists are at /p/pl, and
  // searches say what was searched for.
  const ITEM_PAGE = /\/(p|pdp|dp|ip|pd|products?|itm|item|listing)\/[^/]|\.product\./i
  const isItemPage = () => ITEM_PAGE.test(location.pathname) && !/\/p\/pl\/?$/i.test(location.pathname) &&
    !/[?&](q|d|query|keywords?|search\w*|ntt)=/i.test(location.search) && !isListing()

  // Who it's for, when only the page's title or address says so ("Clifton 11"
  // at /p/womens-hoka-clifton-11)
  const WHO = /\b(men|mens|women|womens|kids|boys|girls|toddlers?)\b/g
  const whoFor = () => [...new Set((document.title + ' ' + location.pathname).toLowerCase().replace(/['’]/g, '').match(WHO) || [])].sort().join(' ')

  // The page's product, or null
  function read() {
    if (isPersonal()) return null
    let product = null
    try { product = extract() } catch { /* page did something odd */ }
    if (!product?.title) return null
    // "Product" markup with no price, brand or code, on a page with nothing to
    // buy: a service, a place or a list of them
    if (/^(jsonld|microdata|opengraph)$/.test(product.source) && !product.price && !product.priced && !product.brand && !product.key && !sells()) return null
    if (/^(jsonld|microdata|opengraph)$/.test(product.source) && !product.price && !product.priced && isListing()) return null
    // Error pages that still carry product markup ("Product not found")
    if (/^(product |page )?not found|^404\b|^sorry|unavailable$|^(we )?(couldn|can|could ?no|can ?no).{0,2}t find (this|that|the|your) (page|item|product)/i.test(product.title.trim())) return null
    return product
  }

  // SPA stores can keep a stale sku in the page while the title changes, so
  // the path and the details decide whether this is a new product.
  const sigOf = (p) => [location.pathname, p.title, p.brand || '', whoFor(), ...(p.categories || [])].join('|')

  // Reads the page over and over while it loads and for a moment after, so
  // the search starts as soon as the product's name is there instead of when
  // the page is done. If the full page says something different (more detail,
  // or several products after all), the corrected answer is sent.
  const SETTLE = 2500 // keep reading this long after the page is parsed
  const SETTLE_AMAZON = 6000 // its product pages keep filling in for longer
  // Some stores (williams-sonoma.com, potterybarn.com) add the product only
  // once the rest has loaded: a product's address with none on it yet is
  // looked at now and then for this long, with the badge already dark
  const LATE = 15000
  let lastSent = null
  let lastTitle = null
  let lastPage = null
  let timer = null
  let reading = false
  let step = () => {}
  let watchId = 0
  let sent = [] // what this page's reading sent, for the self-check
  let waiting = [] // popups waiting to hear whether there's a product

  // movedFrom: the last page's product title, when the address changed
  // without a page load (the old product can stay on screen for a moment)
  function watch(movedFrom = null, opened = Date.now()) {
    lastSent = null
    reading = true
    sent = []
    const id = ++watchId
    let settledFrom = 0
    let seen = null
    let seenAt = 0
    step = () => {
      clearTimeout(timer)
      if (cutOff()) return
      if (off) return finish(false)
      if (addressChanged()) return // reading starts over for the new address
      const now = Date.now()
      const parsed = document.readyState !== 'loading'
      if (parsed && !settledFrom) settledFrom = now
      const product = read()
      if (product) {
        const sig = sigOf(product)
        if (sig !== seen) { seen = sig; seenAt = now }
        if (sig !== lastSent && now - seenAt >= patience(product, parsed, movedFrom)) {
          lastSent = sig
          // Same page as last time if only the end of the address changed
          const page = location.pathname + '|' + product.title
          const again = sent.length > 0 || page === lastPage
          lastPage = page
          lastTitle = product.title
          send(product, false, again)
          sent.push({ title: product.title, brand: product.brand || '', at: Date.now() })
          answer(true)
        }
      } else if (parsed && lastSent) {
        lastSent = null
        tell({ action: 'clearProduct' }).catch(() => {})
      }
      const settled = parsed && now - settledFrom >= (amazonProduct() ? SETTLE_AMAZON : SETTLE)
      const giveUp = !product && (isPrivate() || isArticle())
      // Nothing yet, or something that just appeared and isn't sent yet
      if (settled && !giveUp && now - settledFrom < LATE && (product ? !lastSent : isItemPage())) {
        if (reading) finish(true)
        timer = setTimeout(step, 600)
        return
      }
      if (settled || (parsed && giveUp)) {
        finish(reading || !!lastSent)
        if (!lastSent) logNoProduct()
        return selfCheck(id, opened, settledFrom)
      }
      timer = setTimeout(step, lastSent ? 400 : 120)
    }
    step()
  }

  // Client-side navigation: no page load, only a new address
  let href = location.href
  let path = location.pathname
  function addressChanged() {
    if (cutOff()) return true
    if (location.href === href) return false
    href = location.href
    const moved = location.pathname !== path
    path = location.pathname
    if (!off) watch(moved ? lastTitle : null)
    return true
  }

  // Test copies only: once the page has fully loaded, read it again and
  // compare. The service worker checks the badge and writes the answer to the
  // test log, so problems show up without anyone watching for them.
  // (Test-only: delete with the test log before publishing.)
  async function selfCheck(id, opened, parsedAt) {
    if (!debug || isPrivate() || (!sent.length && !amazonProduct())) return
    const loadedBy = Date.now() + 15000
    while (document.readyState !== 'complete' && Date.now() < loadedBy) await new Promise(r => setTimeout(r, 300))
    const loadedAt = Date.now()
    await new Promise(r => setTimeout(r, 2000))
    if (id !== watchId || off) return // on another page by now
    const p = read()
    const nav = performance.getEntriesByType('navigation')[0]
    tell({
      action: 'selfCheck', amazon: amazonProduct(), page: document.title.slice(0, 120), hidden: document.hidden,
      layout: !amazonProduct() || (p && (p.brand || !/\/clp\//i.test(location.pathname))) ? undefined : layout(),
      sent, now: p && { title: p.title, brand: p.brand || '' }, opened, parsedAt,
      // The browser's own time for the full load, when it's this page's
      loadedAt: opened === pageOpenedAt() && nav?.loadEventEnd ? Math.round(performance.timeOrigin + nav.loadEventEnd) : loadedAt,
    }).catch(() => {})
  }
  // An Amazon page the reader couldn't read, or a /clp/ page with no brand:
  // where it might keep them
  const layout = () => {
    let card = document.querySelector('[id^="clp-card-title-text"]')
    while (card?.parentElement && card.parentElement.querySelectorAll('[id^="clp-card-title-text"]').length === 1) card = card.parentElement
    const say = (el) => (el.tagName + (el.id ? '#' + el.id : '') + (el.classList[0] ? '.' + el.classList[0] : '') + ': ' + (el.content || el.textContent || '').trim().replace(/\s+/g, ' ')).slice(0, 160)
    const some = (css, n) => [...document.querySelectorAll(css)].filter(e => (e.content || e.textContent || '').trim()).slice(0, n).map(say)
    return {
      card: card ? (card.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 400) : null,
      heads: some('h1, h2', 6), titled: some('main [id*="title" i], #dp [id*="title" i], #a-page [id*="title" i]', 10),
      meta: some('meta[property="og:title"], meta[name="title"]', 3), brand: some('[id*="byline" i], [id*="brand" i]', 4),
      canonical: document.querySelector('link[rel="canonical"]')?.href.slice(0, 200) || null, elements: document.querySelectorAll('*').length,
    }
  }
  const pageOpenedAt = () => Math.round(performance.timeOrigin + (performance.getEntriesByType('navigation')[0]?.activationStart || 0))

  // How long a product must stay the same before it's trusted
  function patience(product, parsed, movedFrom) {
    if (movedFrom && product.title === movedFrom) return 2000
    // The page's own summary often comes just before fuller product data
    if (parsed) return product.source === 'heading' ? 1500 : product.source === 'opengraph' && !product.brand ? 500 : 0
    // Amazon puts the brand right after the title
    if (!product.brand) return product.source === 'amazon' ? 1200 : 700
    if (product.source === 'amazon' || product.source === 'site') return 0
    return product.source === 'jsonld' ? 100 : 700
  }

  function finish(report) {
    clearTimeout(timer)
    reading = false
    answer(!!lastSent)
    // Always say so: the badge may be animating from the address alone
    if (report && !lastSent) {
      tell({ action: 'clearProduct' }).catch(() => {})
    }
  }

  function answer(found) {
    for (const reply of waiting.splice(0)) reply({ found })
  }

  // Blog posts can have product-looking addresses: stop looking right away
  const isArticle = () => /^(article|profile|video)/i.test(document.querySelector('meta[property="og:type"]')?.content || '') && !sells()

  // Only pages that sell something: an Instagram post or a blog article can
  // have the same kind of address. Sold out counts too: Target swaps "Add to
  // cart" for "Notify me when available".
  const sells = () => /(^|\.)(amazon|walmart)\./.test(location.hostname) ||
    [...document.querySelectorAll('button, [role="button"], input[type="submit"], a')].some(b =>
      /^\s*(add to (cart|bag|basket|trolley)|buy (it )?now|notify me when|sold out|out of stock|pre-?order)\b/i.test(b.value || b.getAttribute('aria-label') || b.textContent || ''))

  // Product-looking URL but no product found: worth knowing when testing
  // (logged only by unpacked installs; see service-worker.js)
  const PRODUCT_URL = /\/(dp|pdp|gp\/product|ip|p|pd|product|products|item|itm|listing)\//i
  function logNoProduct() {
    if (isPersonal()) return
    if (debug) console.log('[workerowned] ' + JSON.stringify({ outcome: 'no-product' }))
    if (PRODUCT_URL.test(location.pathname) && sells()) tell({ action: 'noProduct', title: document.title.slice(0, 200) }).catch(() => {})
  }

  // force: the person clicked the icon to check this page (works even with
  // automatic checking turned off)
  // again: a second reading of a page that already sent one
  function send(product, force = false, again = false) {
    tell({
      force,
      again,
      search: !!product.search,
      action: 'checkProduct',
      site: location.hostname.replace(/^www\./, ''),
      key: location.hostname + ':' + (product.key || location.pathname),
      title: product.title.slice(0, 300),
      brand: (product.brand || '').slice(0, 100),
      price: product.price ? String(product.price) : null,
      categories: (product.categories || []).slice(0, 8),
      who: whoFor(),
      source: product.source || null,
    }).catch(() => {})
  }

  // Debug mode: log what the extension decided (see service-worker.js)
  let debug = false

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (debug && msg.action === 'woResult') console.log('[workerowned] ' + JSON.stringify(msg.info))
    // The popup asks for a check of this page (no result yet, or checking is off)
    if (msg.action === 'woCheckNow' && !off) {
      const product = read()
      if (product) {
        lastSent = sigOf(product)
        lastTitle = product.title
        send(product, true)
        sent.push({ title: product.title, brand: product.brand || '', at: Date.now() })
      } else if (reading) {
        // Still loading: answer once the page has been read
        waiting.push(sendResponse)
        return true
      }
      sendResponse({ found: !!product })
    }
  })
  // Off mode: the page isn't looked at at all. Starts (or stops) when the
  // mode changes, without reloading the page.
  let off = true
  let started = false
  const resolveMode = (st) => ['on', 'silent', 'off'].includes(st.mode) ? st.mode : !st.enabled ? 'off' : !st.animate ? 'silent' : 'on'
  chrome.storage.sync.get({ mode: null, enabled: true, animate: true }).then(st => {
    off = resolveMode(st) === 'off'
    if (!off) startWhenSeen()
  }).catch(() => { off = false; startWhenSeen() })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes.mode) return
    off = changes.mode.newValue === 'off'
    if (off) lastSent = null
    else if (!started) startWhenSeen()
    else watch()
  })

  // Chrome can load a page ahead of time, before the person goes to it
  function startWhenSeen() {
    if (!document.prerendering) return start()
    document.addEventListener('prerenderingchange', () => { if (!off && !started) start() }, { once: true })
  }

  function start() {
    started = true
    // Debug mode: log decisions to the page console (unpacked installs, or
    // chrome.storage.local debug = true). Web Store installs stay quiet.
    chrome.storage.local.get('debug').then(d => { debug = debug || !!d.debug }).catch(() => {})
    tell({ action: 'isDev' }).then(dev => { debug = debug || !!dev }).catch(() => {})
    watch(null, pageOpenedAt())
    document.addEventListener('readystatechange', () => { if (reading) step() })
    // Back/forward can bring a page back exactly as it was left, but the
    // badge starts over
    window.addEventListener('pageshow', (e) => { if (e.persisted && !cutOff() && !off) watch() })
    ticker = setInterval(addressChanged, 250)
  }
})()
