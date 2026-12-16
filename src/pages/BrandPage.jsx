import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import OwnershipBadge from '../components/OwnershipBadge'
import Breadcrumbs from '../components/Breadcrumbs'
import Footer from '../components/Footer'
import { faviconUrl } from '../lib/utils'
import { dataUrl } from '../lib/dataUrl'
import { getPageData } from '../lib/pageData'
import { brandTitle, brandDescription, listStores } from '../lib/brands'

// "Nike from employee-owned stores": one big brand, sold by worker-owned and
// employee-owned retailers. Data: public/data/brands/<slug>.json (scripts/build-brands.mjs).
// Prerendered with its products in the HTML, so search engines see them.
export default function BrandPage() {
  const { brand: slug } = useParams()
  const path = `/brand/${slug}`
  const [loaded, setLoaded] = useState(() => ({ slug, data: getPageData(path), missing: false }))
  const brand = loaded.slug === slug ? loaded.data : null
  const missing = loaded.slug === slug && loaded.missing

  useEffect(() => {
    if (brand) return
    fetch(dataUrl(`brands/${slug}.json`))
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => setLoaded({ slug, data, missing: false }))
      .catch(() => setLoaded({ slug, data: null, missing: true }))
  }, [slug, brand])

  useEffect(() => {
    if (!brand) return
    const title = brandTitle(brand)
    const desc = brandDescription(brand)
    const canonical = `https://www.workerowned.info${path}`
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute('content', desc)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', desc)
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', title)
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', desc)
  }, [brand, path])

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">
        <Breadcrumbs items={[
          { label: 'Marketplace', to: '/' },
          { label: 'Brands', to: '/brands' },
          { label: brand?.name || '' },
        ]} />
        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-7">
          {brand ? (
            <>
              <h1 className="text-2xl font-bold tracking-tight text-[#0b1f3a]">{brand.name} from employee-owned stores</h1>
              <p className="text-sm text-gray-600 leading-relaxed mt-2 max-w-3xl">
                You don't need Amazon for {brand.name}. {listStores(brand.stores.map(s => s.name))} {brand.stores.length > 1 ? 'sell' : 'sells'} it,
                and {brand.stores.length > 1 ? 'they are' : 'it is'} owned by the people who work there. Every link goes straight to the store.
              </p>

              <div className="flex flex-col gap-2 mt-4 mb-6">
                {brand.stores.map(s => (
                  <div key={s.name} className="flex items-start gap-2.5 bg-[#f5f5f7] rounded-lg px-3 py-2.5">
                    {faviconUrl(s.url) && <img src={faviconUrl(s.url)} alt="" className="w-4 h-4 mt-0.5 shrink-0" loading="lazy" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link to={`/store/${s.slug}`} className="text-sm font-semibold text-[#003580] hover:text-[#9B0620] transition-colors">{s.name}</Link>
                        {s.ownership_type && <OwnershipBadge type={s.ownership_type} />}
                      </div>
                      {s.notes && <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{s.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>

              <h2 className="text-lg font-bold text-gray-900 mb-3">{brand.name} picks</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                {brand.products.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
              <div className="mt-5 text-center">
                <Link to={`/?q=${encodeURIComponent(brand.name)}`} className="text-sm font-semibold text-[#003580] hover:text-[#9B0620] transition-colors">
                  Search all {brand.name} →
                </Link>
              </div>
            </>
          ) : missing ? (
            <p className="text-sm text-gray-600">We don't have a page for that brand. <Link to="/brands" className="text-[#003580] hover:text-[#9B0620]">See all brands</Link></p>
          ) : (
            <p className="text-sm text-gray-400 animate-pulse">Loading…</p>
          )}
        </div>
        <div className="mt-3 text-center">
          <Link to="/brands" className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">← All brands</Link>
        </div>
      </main>
      <Footer />
    </div>
  )
}
