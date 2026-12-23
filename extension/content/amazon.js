// Amazon adapter. Amazon pages don't carry reliable schema.org Product data,
// so detect.js asks this for the product on amazon.* hosts.

globalThis.__woAmazon = {
  matches(host) {
    return /(^|\.)amazon\.[a-z.]+$/.test(host)
  },

  // The product code in the address (/dp/, /gp/product/, /clp/, and the
  // mobile /gp/aw/d/), or null when it isn't a product page
  productId() {
    const m = location.pathname.match(/\/(?:dp|clp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)
    return m && m[1].toUpperCase()
  },

  // /clp/ pages: the item in a card of its own, then cards of similar ones.
  // The first card is the page's item; the page's own title has to agree.
  fromCards(asin) {
    if (!/\/clp\//i.test(location.pathname)) return null
    const CARD = '[id^="clp-card-title-text"]'
    const el = document.querySelector(CARD)
    const title = el ? el.textContent.trim().replace(/\s+/g, ' ') : ''
    if (!title) return null
    // The page's titles word it differently ("SmartWool Hike ..., Black,
    // Large"), and can be empty: sharing two words with either is enough
    const words = (s) => new Set(String(s || '').toLowerCase().replace(/amazon\.com/g, ' ').match(/[a-z0-9]{3,}/g) || [])
    const mine = words(title)
    const pages = [document.querySelector('meta[name="title"], meta[property="og:title"]')?.content, document.title].map(words).filter(w => w.size)
    const agree = (page) => [...mine].filter(w => page.has(w)).length >= Math.min(2, mine.size, page.size)
    if (pages.length && !pages.some(agree)) return null
    // The brand or artist is the text right above the name in the same card
    // ("Amazon's Choice", "Fleetwood Mac", "Rumours"), never a neighbor's
    let card = el
    while (card.parentElement && card.parentElement !== document.body && card.parentElement.querySelectorAll(CARD).length === 1) card = card.parentElement
    const LABEL = /^(your pick|overall pick|best seller|top rated|amazon.?s choice|sponsored|new|limited time deal|deal|climate pledge.*|small business|#?\d.*|.*\d%.*|.*[$:].*)$/i
    let brand = ''
    const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
    for (let n = texts.nextNode(); n && !el.contains(n); n = texts.nextNode()) {
      if (/^(script|style|noscript)$/i.test(n.parentElement.tagName)) continue
      const t = n.textContent.trim().replace(/\s+/g, ' ')
      if (t) brand = t
    }
    if (brand.length > 60 || LABEL.test(brand)) brand = ''
    return { key: 'amazon:' + asin, title, brand, categories: [], price: null }
  },

  extract() {
    const asin = this.productId()
    if (!asin) return null

    const titleEl = document.getElementById('productTitle') || document.querySelector('#title span')
    const title = titleEl ? titleEl.textContent.trim() : null
    if (!title) return this.fromCards(asin)

    // Books: the authors. Everything else: "Visit the Nike Store" / "Brand: Nike"
    let brand = [...document.querySelectorAll('#bylineInfo .author a.a-link-normal')]
      .map(a => a.textContent.trim()).filter(Boolean).slice(0, 2).join(' ')
    if (!brand) {
      // The byline, or the "Brand" row of the details table when there's none
      const el = [document.getElementById('bylineInfo'), document.querySelector('tr.po-brand td:last-child')]
        .find(e => e && e.textContent.trim())
      brand = el ? el.textContent.trim().replace(/\s+/g, ' ')
        .replace(/^(Visit the|Shop( the)?)\s+/i, '').replace(/\s+Store$/i, '').replace(/^Brand:\s*/i, '')
        .replace(/^See more\s+(.+?)\s+products$/i, '$1') : ''
    }

    const crumbs = document.querySelectorAll('#wayfinding-breadcrumbs_container a')
    const categories = [...crumbs].map(a => a.textContent.trim()).filter(Boolean)

    const priceEl = document.querySelector('#corePrice_feature_div .a-offscreen, span.a-price .a-offscreen')
    const price = priceEl ? priceEl.textContent.trim() : null

    return { key: 'amazon:' + asin, title, brand, categories, price }
  },
}
