import { useEffect, useState } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import marketplaceData from '../data/marketplace.json'
import { slugify, displayTags, faviconUrl, dedupeByUrl, displayTitle, priceLabel } from '../lib/utils'
import OwnershipBadge from '../components/OwnershipBadge'
import ProductImage from '../components/ProductImage'
import Pagination from '../components/Pagination'
import Footer from '../components/Footer'
import Breadcrumbs from '../components/Breadcrumbs'
import { dataUrl } from '../lib/dataUrl'

const STORE_BY_SLUG = Object.fromEntries(
  [...marketplaceData].reverse().map(s => [slugify(s.name), s])
)

function ProductCard({ p }) {
  const { name, byline, format } = displayTitle(p)
  const detail = [byline, format].filter(Boolean).join(' · ')
  return (
    <a
      href={p.url}
      target="_blank"
      rel="noopener"
      className="bg-[#f5f5f7] rounded-xl overflow-hidden hover:ring-1 hover:ring-[#003580] transition-all group"
    >
      {p.image && (
        <div className="aspect-square w-full overflow-hidden bg-gray-100 relative">
          <ProductImage src={p.image} alt={p.title} productUrl={p.url} />
          {p.available === false && (
            <span className="absolute top-1.5 left-1.5 bg-gray-800/75 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded">Sold out</span>
          )}
        </div>
      )}
      <div className="px-3 py-2">
        <p className="text-xs font-semibold text-gray-800 leading-snug line-clamp-2">{name}</p>
        {detail && <p className="text-[11px] text-gray-500 leading-snug truncate mt-0.5">{detail}</p>}
        {p.price && <p className="text-xs font-semibold text-[#003580] mt-0.5">{priceLabel(p)}</p>}
      </div>
      {displayTags(p.tags)?.length > 0 && (
        <div className="px-3 pb-2 hidden group-hover:block">
          <p className="text-[10px] text-gray-400 leading-snug line-clamp-1">{displayTags(p.tags).join(' · ')}</p>
        </div>
      )}
    </a>
  )
}

function StoreProductsPage() {
  const { store, section } = useParams()
  const entry = STORE_BY_SLUG[store]
  const [products, setProducts] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [sectionLabel, setSectionLabel] = useState(section)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!entry) return
    // Load section info from store summary to get the display label
    fetch(dataUrl(`stores/${store}.json`))
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => {
        const si = (data.sectionIndex || []).find(s => s.slug === section)
        if (si) setSectionLabel(si.label)
      })
      .catch(() => {})
  }, [entry, store, section])

  useEffect(() => {
    if (!entry) return
    fetch(dataUrl(`stores/${store}/${section}-${page}.json`))
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => {
        setProducts(data.products)
        setTotalPages(data.totalPages)
        setTotal(data.total)
      })
      .catch(() => setNotFound(true))
  }, [entry, store, section, page])

  useEffect(() => {
    if (!entry) return
    const label = sectionLabel || section
    document.title = `${entry.name} — ${label} | Worker Owned Marketplace`
    // Search engines should show the store's main page, not each small section
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', `https://www.workerowned.info/store/${store}`)
  }, [entry, store, sectionLabel, section])

  if (!entry) return <Navigate to="/" replace />
  if (notFound) return <Navigate to={`/store/${store}`} replace />

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">
        <Breadcrumbs items={[
          { label: 'Marketplace', to: '/' },
          { label: entry.name, to: `/store/${store}` },
          { label: sectionLabel },
        ]} />
        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-8">
          <div className="flex items-center justify-center gap-3 mb-1">
            <Link to="/" className="text-2xl font-bold tracking-tight text-gray-900">Market Place</Link>
          </div>
          <p className="text-center text-sm text-gray-500 mb-5">Shop worker and employee owned online</p>

          <div className="mb-4">
            <h1 className="flex items-center gap-2 mb-1">
              {faviconUrl(entry.url) && <img src={faviconUrl(entry.url)} alt="" className="w-5 h-5 shrink-0" loading="lazy" />}
              <Link
                to={`/store/${store}`}
                className="text-lg font-bold text-[#003580] hover:text-[#002660] transition-colors leading-snug"
              >
                {entry.name}
              </Link>
            </h1>
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wide capitalize">
              {sectionLabel} <span className="text-gray-400 font-normal">({total.toLocaleString()} products)</span>
            </h2>
          </div>

          {products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                {products.map(p => (
                  <ProductCard key={p.id} p={p} />
                ))}
              </div>
              <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
            </>
          ) : (
            <div className="text-center py-8">
              <div className="inline-block h-6 w-6 border-2 border-gray-300 border-t-gray-700 rounded-full animate-spin mb-3" />
              <p className="text-sm text-gray-500 font-medium">Loading...</p>
            </div>
          )}
        </div>

        <div className="mt-3 text-center flex flex-col gap-1">
          <Link to={`/store/${store}`} className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
            ← {entry.name}
          </Link>
          <Link to="/" className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
            ← All categories
          </Link>
        </div>
      </main>

      <Footer showSources />
    </div>
  )
}

export default StoreProductsPage
