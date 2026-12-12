// Builds the product search index off the main thread (several seconds on
// ~200K products) and answers queries with result ids, so the page never freezes.
import { buildProductIndex, searchProducts, hydrateSearchData } from './search'
import { dataUrl } from './dataUrl'

let products = null
let index = null

self.onmessage = async ({ data: msg }) => {
  if (msg.type === 'load') {
    try {
      const buf = await (await fetch(dataUrl('search.json'))).arrayBuffer()
      // Hand the page its own copy so search.json is only downloaded once
      const copy = buf.slice(0)
      self.postMessage({ type: 'data', buf: copy }, [copy])
      products = hydrateSearchData(JSON.parse(new TextDecoder().decode(buf)))
      index = buildProductIndex(products)
      self.postMessage({ type: 'ready' })
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err) })
    }
  } else if (msg.type === 'search') {
    const ids = index ? searchProducts(msg.query, products, index).map(p => p.id) : []
    self.postMessage({ type: 'results', query: msg.query, ids })
  }
}
