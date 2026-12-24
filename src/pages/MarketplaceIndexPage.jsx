import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpDown, ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { SECTIONS } from '../lib/categories'
import { searchCompanies, hydrateSearchData } from '../lib/search'
import marketplaceData from '../data/marketplace.json'
import { slugify, faviconUrl, dedupeByUrl, thumbUrl } from '../lib/utils'
import OwnershipBadge from '../components/OwnershipBadge'
import ProductCard from '../components/ProductCard'
import PickRow from '../components/PickRow'
import { PICK_GROUPS } from '../lib/picks'
import Pagination from '../components/Pagination'
import Footer from '../components/Footer'
import FilterSidebar from '../components/FilterSidebar'
import SpreadTheWord from '../components/SpreadTheWord'
import { dataUrl } from '../lib/dataUrl'


// The search API gives no progress events, so the bar eases toward 95% over time
// (about 40% at 1s, 77% at 3s, 92% at 6s) and disappears when results arrive.
function SearchProgress() {
  const [pct, setPct] = useState(4)
  useEffect(() => {
    const start = Date.now()
    const id = setInterval(() => {
      const t = (Date.now() - start) / 1000
      setPct(4 + 91 * (1 - Math.exp(-t / 1.8)))
    }, 100)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="py-8 px-2">
      <div
        className="h-1.5 w-full max-w-sm mx-auto bg-gray-100 rounded-full overflow-hidden"
        role="progressbar"
        aria-label="Loading search results"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className="h-full bg-[#003580] rounded-full transition-[width] duration-100 ease-linear" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// Shown above the results when the search names a store. Stores with products
// here open their page on this site, the others open their own website.
function StoreLink({ store }) {
  const cls = 'flex items-center gap-3 bg-white rounded-md border border-gray-200 shadow-sm w-full px-4 py-3 mb-3 hover:border-[#003580] transition-colors'
  const inner = (
    <>
      {store.url && <img src={faviconUrl(store.url)} alt="" width="20" height="20" className="shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-gray-900">{store.name}</span>
          <OwnershipBadge type={store.ownership_type} />
        </span>
        <span className="block text-xs text-[#003580]">{store.hasPage ? 'See everything from this store' : 'Visit their website'}</span>
      </span>
      <ChevronRight size={16} className="text-gray-400 shrink-0" />
    </>
  )
  return store.hasPage
    ? <Link to={`/store/${slugify(store.name)}`} className={cls}>{inner}</Link>
    : <a href={store.url} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
}

function pickFeatured(items) {
  // Pick 2 per bucket from pre-curated pool
  // Rules: one per store globally, prefer different categories within each bucket
  // Pick order: most constrained buckets first (movement has fewest stores)
  const usedStores = new Set()
  const pickOrder = ['movement', 'cool', 'staff', 'hits']
  const result = {}
  for (const bucket of pickOrder) {
    const pool = items.filter(i => i.pick === bucket && i.available !== false && !usedStores.has(i.store_name))
      .sort(() => Math.random() - 0.5)
    const picked = []
    const bucketSections = new Set()
    // First pass: prefer different sections
    for (const item of pool) {
      if (picked.length >= 2) break
      if (bucketSections.has(item.site_section)) continue
      usedStores.add(item.store_name)
      bucketSections.add(item.site_section)
      picked.push(item)
    }
    // Second pass: drop section constraint if needed
    if (picked.length < 2) {
      for (const item of pool) {
        if (picked.length >= 2) break
        if (picked.some(p => p.id === item.id)) continue
        if (usedStores.has(item.store_name)) continue
        usedStores.add(item.store_name)
        picked.push(item)
      }
    }
    result[bucket] = picked
  }
  return PICK_GROUPS.map(g => result[g.slug])
}

function MarketplaceIndexPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') || ''
  const page = parseInt(searchParams.get('page') || '1', 10)
  const sort = searchParams.get('sort') || 'relevance'
  const filterCat = searchParams.get('cat') || ''
  const filterStore = searchParams.get('store') || ''
  const filterPmin = searchParams.get('pmin') || ''
  const filterPmax = searchParams.get('pmax') || ''
  const filterRefine = searchParams.get('refine') || ''
  const [products, setProducts] = useState([])
  const [indexReady, setIndexReady] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [searchResult, setSearchResult] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [featured, setFeatured] = useState([])
  const [companiesExpanded, setCompaniesExpanded] = useState(false)
  const priceDebounceRef = useRef(null)
  const refineDebounceRef = useRef(null)
  const [localPmin, setLocalPmin] = useState(filterPmin)
  const [localPmax, setLocalPmax] = useState(filterPmax)
  const [localRefine, setLocalRefine] = useState(filterRefine)

  const updateParams = useCallback((updates) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === '1' && k === 'page' || v === 'relevance' && k === 'sort') next.delete(k)
        else next.set(k, v)
      }
      return next
    }, { replace: true })
  }, [setSearchParams])


  useEffect(() => { setCompaniesExpanded(false) }, [query])
  useEffect(() => { setLocalPmin(filterPmin) }, [filterPmin])
  useEffect(() => { setLocalPmax(filterPmax) }, [filterPmax])
  useEffect(() => { setLocalRefine(filterRefine) }, [filterRefine])

  const workerRef = useRef(null)
  const warmedRef = useRef(false)

  // Fallback when /api/search is unreachable (e.g. `vite` dev server): a Web
  // Worker downloads search.json, sends the page a copy for display, then
  // builds the index in the browser without freezing the page.
  const startSearchWorker = useCallback(() => {
    if (workerRef.current) return
    const worker = new Worker(new URL('../lib/searchWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data: msg }) => {
      if (msg.type === 'data') {
        setProducts(hydrateSearchData(JSON.parse(new TextDecoder().decode(msg.buf))))
      } else if (msg.type === 'ready') {
        setIndexReady(true)
      } else if (msg.type === 'results') {
        setSearchResult({ query: msg.query, ids: msg.ids, stores: msg.stores })
      } else if (msg.type === 'error') {
        setSearchFailed(true)
      }
    }
    worker.postMessage({ type: 'load', companies: marketplaceData.map(c => c.name) })
    workerRef.current = worker
  }, [])

  // Wake the search function on input focus, so a cold instance has loaded
  // its index by the time the query arrives
  const preloadSearch = useCallback(() => {
    if (warmedRef.current) return
    warmedRef.current = true
    fetch('/api/search?warm=1').catch(() => {})
  }, [])

  useEffect(() => () => workerRef.current?.terminate(), [])

  // The search box is in SiteHeader; it announces focus so search can warm up
  useEffect(() => {
    window.addEventListener('wo:search-focus', preloadSearch)
    return () => window.removeEventListener('wo:search-focus', preloadSearch)
  }, [preloadSearch])

  useEffect(() => {
    fetch(dataUrl('featured.json'))
      .then(r => r.json())
      .then(async items => {
        // Only show picks whose photos load, but never let one slow store hold
        // up the whole section: after 2.5s, choose from the photos that have
        // arrived, or from everything that hasn't failed if that isn't enough.
        const withImage = items.filter(i => i.image)
        const loaded = new Set()
        const failed = new Set()
        const checks = withImage.map(item => new Promise(resolve => {
          const img = new Image()
          img.onload = () => { loaded.add(item); resolve() }
          img.onerror = () => { failed.add(item); resolve() }
          img.src = thumbUrl(item.image)
        }))
        await Promise.race([Promise.all(checks), new Promise(resolve => setTimeout(resolve, 2500))])
        const ready = pickFeatured(withImage.filter(i => loaded.has(i)))
        const full = ready.every(col => col.length === 2)
        setFeatured(full ? ready : pickFeatured(withImage.filter(i => !failed.has(i))))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    document.title = 'Worker Owned | Shop co-op and employee-owned alternatives to Amazon'
    document.querySelector('meta[name="description"]')?.setAttribute('content',
      'Browse worker and employee owned online stores by category or search thousands of products from cooperatives and employee-owned companies.')
    const canonical = 'https://www.workerowned.info/'
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
  }, [])

  // Search on the server; switch to the in-browser worker if the API fails
  useEffect(() => {
    if (!query.trim()) return
    if (workerRef.current) {
      if (indexReady) workerRef.current.postMessage({ type: 'search', query })
      return
    }
    let cancelled = false
    fetch(`/api/search?q=${encodeURIComponent(query)}`)
      .then(r => {
        if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error(`search ${r.status}`)
        return r.json()
      })
      .then(data => {
        if (cancelled) return
        setCatalog(data.catalog)
        setSearchResult({ query: data.query, items: data.results, total: data.total, stores: data.stores })
      })
      .catch(() => { if (!cancelled) startSearchWorker() })
    return () => { cancelled = true }
  }, [query, indexReady, startSearchWorker])

  const allCompanies = useMemo(() => dedupeByUrl(marketplaceData), [])
  const scrapedStores = useMemo(() => new Set(catalog ? catalog.stores : products.map(p => p.store_name)), [catalog, products])
  const companyResults = useMemo(() =>
    searchCompanies(query, allCompanies).filter(c => !scrapedStores.has(c.name) && !searchResult?.stores?.includes(c.name)),
    [query, allCompanies, scrapedStores, searchResult])
  // Ignore a late reply for an earlier query
  const resultIds = searchResult?.query === query ? searchResult : null
  const namedStores = useMemo(() => (resultIds?.stores || []).flatMap(name => {
    const c = marketplaceData.find(m => m.name === name)
    return c ? [{ ...c, hasPage: scrapedStores.has(name) }] : []
  }), [resultIds, scrapedStores])
  const results = useMemo(() => {
    if (!resultIds) return []
    if (resultIds.items) return resultIds.items
    return products.length ? resultIds.ids.map(id => products[id]) : []
  }, [resultIds, products])
  // The API sends at most 5,000 results but reports the full match count
  const resultTotal = resultIds?.total ?? results.length

  // Apply filters: category → store → price → refine keywords
  const filteredResults = useMemo(() => {
    let r = results
    if (filterCat) r = r.filter(p => p.site_section === filterCat)
    if (filterStore) r = r.filter(p => p.store_name === filterStore)
    if (filterPmin) r = r.filter(p => p.price && parseFloat(p.price) >= parseFloat(filterPmin))
    if (filterPmax) r = r.filter(p => p.price && parseFloat(p.price) <= parseFloat(filterPmax))
    const COLOR_SYNONYMS = {
      white: ['white', 'bone', 'cream', 'ivory', 'chalk', 'natural', 'ecru', 'pearl', 'snow', 'sail', 'oatmeal', 'eggshell'],
      black: ['black', 'onyx', 'jet', 'ebony', 'charcoal', 'midnight'],
      red: ['red', 'crimson', 'scarlet', 'burgundy', 'maroon', 'cardinal', 'ruby', 'garnet', 'wine'],
      blue: ['blue', 'navy', 'cobalt', 'indigo', 'azure', 'sapphire', 'royal', 'slate', 'denim'],
      green: ['green', 'olive', 'sage', 'forest', 'emerald', 'hunter', 'moss', 'pine', 'cedar', 'seaweed', 'basil'],
      brown: ['brown', 'tan', 'khaki', 'camel', 'mocha', 'coffee', 'espresso', 'walnut', 'chestnut', 'chocolate', 'taupe', 'cinnamon'],
      pink: ['pink', 'rose', 'blush', 'coral', 'salmon', 'fuchsia', 'magenta', 'mauve'],
      grey: ['grey', 'gray', 'heather', 'ash', 'pewter', 'silver', 'stone', 'smoke', 'graphite', 'cement'],
      orange: ['orange', 'rust', 'copper', 'amber', 'tangerine', 'peach', 'apricot'],
      yellow: ['yellow', 'gold', 'mustard', 'lemon', 'canary', 'honey', 'maize'],
      purple: ['purple', 'violet', 'plum', 'lavender', 'lilac', 'amethyst', 'eggplant', 'grape'],
    }
    const terms = filterRefine.toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length > 0) {
      const termPatterns = terms.map(t => {
        const synonyms = COLOR_SYNONYMS[t] || COLOR_SYNONYMS[t.replace(/s$/, '')]
        if (synonyms) {
          const alts = synonyms.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
          return new RegExp(`(?:^|[^a-z])(?:${alts})(?:[^a-z]|$)`, 'i')
        }
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const alt = escaped.endsWith('s') ? `(?:${escaped}|${escaped.slice(0, -1)})` : `(?:${escaped}|${escaped}s)`
        return new RegExp(`(?:^|[^a-z])${alt}(?:[^a-z]|$)`, 'i')
      })
      r = r.filter(p => {
        const text = (p.title || '') + ' ' + (p.product_type || '') + ' ' + (p.tags || []).join(' ')
        return termPatterns.every(re => re.test(text))
      })
    }
    return r
  }, [results, filterCat, filterStore, filterPmin, filterPmax, filterRefine])

  const PER_PAGE = 60

  const sortedResults = useMemo(() => {
    if (sort === 'relevance') return filteredResults
    const sorted = [...filteredResults]
    if (sort === 'price-asc') sorted.sort((a, b) => (parseFloat(a.price) || 0) - (parseFloat(b.price) || 0))
    if (sort === 'price-desc') sorted.sort((a, b) => (parseFloat(b.price) || 0) - (parseFloat(a.price) || 0))
    if (sort === 'store') sorted.sort((a, b) => (a.store_name || '').localeCompare(b.store_name || ''))
    return sorted
  }, [filteredResults, sort])

  const totalPages = Math.ceil(sortedResults.length / PER_PAGE)
  const pagedResults = sortedResults.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  const storeCount = useMemo(() => catalog ? catalog.storeCount : new Set(products.map(p => p.store_url)).size, [catalog, products])
  const productCount = catalog ? catalog.count : products.length

  const searching = query.trim().length > 0
  const searchLoading = searching && !searchFailed && resultIds === null

  const handlePriceChange = useCallback((pmin, pmax) => {
    setLocalPmin(pmin)
    setLocalPmax(pmax)
    clearTimeout(priceDebounceRef.current)
    priceDebounceRef.current = setTimeout(() => {
      updateParams({ pmin, pmax, page: '1' })
    }, 300)
  }, [updateParams])

  const handleRefineChange = useCallback((refine) => {
    setLocalRefine(refine)
    clearTimeout(refineDebounceRef.current)
    refineDebounceRef.current = setTimeout(() => {
      updateParams({ refine, page: '1' })
    }, 300)
  }, [updateParams])

  const handleClearFilters = useCallback(() => {
    setLocalPmin('')
    setLocalPmax('')
    setLocalRefine('')
    updateParams({ cat: '', store: '', pmin: '', pmax: '', refine: '', page: '1' })
  }, [updateParams])

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">

        <h1 className="sr-only">Worker Owned Market Place: shop worker and employee owned businesses online</h1>

        <Link to="/holiday-gifts" className="block rounded-2xl border-2 border-[#1e3a5f] bg-gradient-to-r from-sky-50 to-rose-50 w-full px-4 py-3 mb-3 text-center hover:border-[#0f2440] hover:shadow-md transition-all">
          <span className="text-sm font-extrabold tracking-tight uppercase">
            <span className="text-rose-700">🎁 Holiday Gift Guide: </span>
            <span className="text-[#1e3a5f]">Gifts From Worker-Owned Companies</span>
          </span>
        </Link>

        {searching ? (
          searchLoading ? (
            <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-5">
              <SearchProgress />
            </div>
          ) : results.length === 0 && (companyResults.length === 0 || namedStores.length > 0) ? (
            <div>
            {namedStores.map(s => <StoreLink key={s.name} store={s} />)}
            <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-5">
              <div className="text-center py-4">
                <p className="text-sm text-gray-500 mb-4">{namedStores.length > 0 ? 'We don\u2019t have their products listed here yet.' : `No results for "${query}"`}</p>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Browse by category</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {SECTIONS.map(cat => (
                    <Link
                      key={cat.slug}
                      to={`/${cat.slug}`}
                      className="py-1.5 px-3 rounded-lg text-xs font-medium bg-[#f5f5f7] text-gray-600 hover:text-[#003580] hover:bg-blue-50 transition-colors"
                    >
                      {cat.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
            </div>
          ) : (
            <div className="flex flex-col xl:flex-row gap-4 xl:items-start">
              <FilterSidebar
                products={results}
                activeCategory={filterCat}
                activeStore={filterStore}
                priceMin={localPmin}
                priceMax={localPmax}
                refine={localRefine}
                onCategoryChange={cat => updateParams({ cat, page: '1', store: '' })}
                onStoreChange={store => updateParams({ store, page: '1' })}
                onPriceChange={handlePriceChange}
                onRefineChange={handleRefineChange}
                onClear={handleClearFilters}
              />
              <div className="flex-1 min-w-0">
                {namedStores.map(s => <StoreLink key={s.name} store={s} />)}
                {/* Inline refine bar - always visible */}
                <div className="bg-white rounded-2xl border border-[#003580]/40 shadow-sm w-full px-4 py-3 mb-3 flex items-center gap-2">
                  <SlidersHorizontal size={14} className="text-gray-400 shrink-0" />
                  <input
                    type="text"
                    value={localRefine}
                    onChange={e => handleRefineChange(e.target.value)}
                    placeholder="Narrow results (e.g. red, mens, large)..."
                    className="flex-1 text-sm outline-none bg-transparent placeholder-gray-500"
                  />
                  {localRefine && (
                    <button
                      onClick={() => handleRefineChange('')}
                      className="text-xs text-gray-400 hover:text-gray-600 shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-5">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-gray-400">
                      {filteredResults.length === results.length
                        ? `${resultTotal.toLocaleString()} result${resultTotal !== 1 ? 's' : ''}`
                        : `${filteredResults.length} of ${resultTotal.toLocaleString()} results`}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <ArrowUpDown size={12} className="text-gray-400" />
                      <select
                        value={sort}
                        onChange={e => updateParams({ sort: e.target.value, page: '1' })}
                        className="text-xs text-gray-500 bg-transparent border-none outline-none cursor-pointer"
                      >
                        <option value="relevance">Relevance</option>
                        <option value="price-asc">Price: Low to High</option>
                        <option value="price-desc">Price: High to Low</option>
                        <option value="store">Store A–Z</option>
                      </select>
                    </div>
                  </div>
                  {filteredResults.length === 0 ? (
                    <div className="text-center py-4">
                      <p className="text-sm text-gray-500 mb-2">No results match your filters.</p>
                      <button onClick={handleClearFilters} className="text-xs text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
                        Clear all filters
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                        {pagedResults.map(p => (
                          <ProductCard key={p.id} product={p} />
                        ))}
                      </div>
                      <Pagination page={page} totalPages={totalPages} onPageChange={p => updateParams({ page: String(p) })} />
                    </>
                  )}
                </div>
                {companyResults.length > 0 && (
                  <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full mt-4">
                    <button
                      onClick={() => setCompaniesExpanded(e => !e)}
                      className="w-full px-6 py-4 flex items-center justify-between"
                    >
                      <p className="text-xs text-gray-400 text-left">You may find similar items at these worker or employee owned companies — visit their sites too</p>
                      <ChevronDown size={14} className={`text-gray-400 transition-transform ${companiesExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    {companiesExpanded && (
                      <div className="px-6 pb-5 space-y-2">
                        {companyResults.slice(0, 10).map(c => (
                          <Link key={c.id} to={`/store/${slugify(c.name)}`} className="flex items-center gap-3 bg-[#f5f5f7] rounded-xl px-4 py-3 hover:bg-blue-50 transition-colors">
                            {c.url && <img src={faviconUrl(c.url)} alt="" width="16" height="16" className="shrink-0" />}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-gray-900 truncate">{c.name}</span>
                                <OwnershipBadge type={c.ownership_type} />
                              </div>
                              {c.notes && <p className="text-xs text-gray-500 truncate">{c.notes}</p>}
                            </div>
                            <span className="text-xs text-gray-400 shrink-0">{c.site_section}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          <>
            {featured.some(col => col.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                {featured.map((col, i) => col.length > 0 && (
                  <section key={PICK_GROUPS[i].slug} className="bg-white rounded-sm px-4.5 py-4 min-w-0 flex flex-col">
                    <h2 className="text-xl font-bold tracking-tight text-[#0b1f3a] mb-3">
                      <Link to={`/picks/${PICK_GROUPS[i].slug}`} className="hover:text-[#9B0620] transition-colors">{PICK_GROUPS[i].label}</Link>
                    </h2>
                    <div className="divide-y divide-gray-200">
                      {col.map(p => <PickRow key={p.id} product={p} />)}
                    </div>
                    <Link to={`/picks/${PICK_GROUPS[i].slug}`} aria-label={`See More: ${PICK_GROUPS[i].label}`} className="mt-auto pt-4 pb-0.5 text-sm font-semibold text-[#003580] hover:text-[#9B0620] transition-colors">
                      See More
                    </Link>
                  </section>
                ))}
              </div>
            )}

            <Link to="/coffee" className="block lg:hidden bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-4 mt-3 hover:border-[#003580] transition-colors">
              <div className="flex items-center justify-center gap-2.5">
                <span className="text-sm text-[#003580] font-semibold"><strong>Quick Tool:</strong> worker owned coffee shops, bars, restaurants, and groceries near you!</span>
              </div>
            </Link>
          </>
        )}

        <p className="text-center text-xs text-gray-400 mt-3">
          {productCount > 0
            ? <>{productCount.toLocaleString()} products from {storeCount} worker and employee owned companies</>
            : <>200,000+ products from 170+ worker and employee owned companies</>}
        </p>

        <SpreadTheWord center className="lg:hidden mx-auto mt-3 w-fit max-w-full" />

        <div className="mt-2 text-center space-y-1">
          <div>
            <Link to="/submit" className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
              Submit a worker or employee owned business &rarr;
            </Link>
          </div>
        </div>
      </main>

      <Footer showSources />
    </div>
  )
}

export default MarketplaceIndexPage
