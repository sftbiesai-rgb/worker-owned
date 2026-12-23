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

  extract() {
    const asin = this.productId()
    if (!asin) return null

    const titleEl = document.getElementById('productTitle') || document.querySelector('#title span')
    const title = titleEl ? titleEl.textContent.trim() : null
    if (!title) return null

    // Books: the authors. Everything else: "Visit the Nike Store" / "Brand: Nike"
    let brand = [...document.querySelectorAll('#bylineInfo .author a.a-link-normal')]
      .map(a => a.textContent.trim()).filter(Boolean).slice(0, 2).join(' ')
    if (!brand) {
      const byline = document.getElementById('bylineInfo')
      brand = byline ? byline.textContent.trim()
        .replace(/^Visit the\s+/i, '').replace(/\s+Store$/i, '').replace(/^Brand:\s*/i, '') : ''
    }

    const crumbs = document.querySelectorAll('#wayfinding-breadcrumbs_container a')
    const categories = [...crumbs].map(a => a.textContent.trim()).filter(Boolean)

    const priceEl = document.querySelector('#corePrice_feature_div .a-offscreen, span.a-price .a-offscreen')
    const price = priceEl ? priceEl.textContent.trim() : null

    return { key: 'amazon:' + asin, title, brand, categories, price }
  },
}
