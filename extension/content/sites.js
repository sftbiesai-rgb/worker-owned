// Site readers for big stores whose pages don't carry full schema.org Product
// data. detect.js asks these first and falls back to the generic reader.
// Each one: matches(host) -> bool, extract() -> product or null.

globalThis.__woSites = [
  // Walmart: no Product JSON-LD, but the page's Next.js data has the product.
  // Client-side navigation can leave that data stale, so it only counts when
  // its item id matches the URL; otherwise use the visible title.
  {
    matches: (host) => /(^|\.)walmart\.com$/.test(host),
    extract() {
      const id = (location.pathname.match(/\/ip\/(?:[^/]+\/)?(\d+)/) || [])[1]
      if (!id) return null
      try {
        const data = JSON.parse(document.getElementById('__NEXT_DATA__')?.textContent || 'null')
        const p = data?.props?.pageProps?.initialData?.data?.product
        if (p && p.name && String(p.usItemId) === id) {
          return {
            key: id,
            title: p.name,
            brand: p.brand || '',
            price: p.priceInfo?.currentPrice?.price ?? null,
            categories: (p.category?.path || []).map(c => c.name).filter(Boolean),
          }
        }
      } catch { /* page data changed shape */ }
      const h1 = document.querySelector('h1')?.textContent.trim()
      if (!h1) return null
      const brand = (document.querySelector('[data-seo-id="brand-name"], a[link-identifier="brandName"]')?.textContent || '')
        .replace(/^visit the\s+|\s+store$/gi, '').trim()
      return { key: id, title: h1, brand, price: null, categories: [] }
    },
  },

  // Google Shopping (the Shopping tab of Google search). An open product
  // panel gives the exact product; otherwise the search itself says what the
  // person is shopping for.
  {
    matches: (host) => /(^|\.)google\.[a-z.]+$/.test(host),
    extract() {
      if (location.pathname !== '/search') return null
      const params = new URLSearchParams(location.search)
      if (params.get('udm') !== '28' && params.get('tbm') !== 'shop') return null
      // The product panel sits on the right; its title is a bold level-2 heading
      if (/[#&]sv=/.test(location.hash)) {
        const heading = [...document.querySelectorAll('[role="heading"][aria-level="2"]')].find(h => {
          const r = h.getBoundingClientRect()
          return r.width > 0 && r.left > window.innerWidth * 0.55 && r.top < window.innerHeight &&
            parseInt(getComputedStyle(h).fontWeight, 10) >= 600 && h.textContent.trim().length > 3
        })
        if (heading) {
          const title = heading.textContent.trim()
          return { key: 'panel:' + title, title, brand: '', price: null, categories: [] }
        }
      }
      const q = (params.get('q') || '').trim()
      // search: words someone typed, not one product's name
      return q ? { search: true, key: 'q:' + q, title: q, brand: '', price: null, categories: [] } : null
    },
  },
]
