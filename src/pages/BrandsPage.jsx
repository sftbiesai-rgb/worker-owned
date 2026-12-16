import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Breadcrumbs from '../components/Breadcrumbs'
import Footer from '../components/Footer'
import { dataUrl } from '../lib/dataUrl'
import { getPageData } from '../lib/pageData'
import { BRANDS_TITLE, BRANDS_DESCRIPTION } from '../lib/brands'
import { SECTIONS } from '../lib/categories'

// Every brand page (/brand/<slug>), from public/data/brands/index.json
export default function BrandsPage() {
  const [allBrands, setBrands] = useState(() => getPageData('/brands'))
  // Niche brands keep their pages (for search engines) but stay off this list
  const brands = allBrands && allBrands.filter(b => !b.small)

  useEffect(() => {
    if (allBrands) return
    fetch(dataUrl('brands/index.json')).then(r => r.json()).then(setBrands).catch(() => setBrands([]))
  }, [allBrands])

  useEffect(() => {
    document.title = BRANDS_TITLE
    document.querySelector('meta[name="description"]')?.setAttribute('content', BRANDS_DESCRIPTION)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', 'https://www.workerowned.info/brands')
  }, [])

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">
        <Breadcrumbs items={[{ label: 'Marketplace', to: '/' }, { label: 'Brands' }]} />
        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-7">
          <h1 className="text-2xl font-bold tracking-tight text-[#0b1f3a]">Big brands from employee-owned stores</h1>
          <p className="text-sm text-gray-600 leading-relaxed mt-2 max-w-3xl">
            The brands you'd look for on Amazon, sold by stores their employees own. Every link goes straight to the store.
          </p>
          {brands ? (
            <>
              <nav className="flex flex-wrap gap-2 mt-4">
                {SECTIONS.filter(c => brands.some(b => (b.cats || []).includes(c.slug))).map(c => (
                  <a key={c.slug} href={`#${c.slug}`} className="text-xs font-medium text-[#003580] bg-[#f5f5f7] hover:bg-gray-200 rounded-full px-3 py-1">{c.label}</a>
                ))}
              </nav>
              {SECTIONS.map(c => {
                const list = brands.filter(b => (b.cats || []).includes(c.slug))
                if (!list.length) return null
                return (
                  <section key={c.slug} id={c.slug} className="mt-8 scroll-mt-4">
                    <h2 className="text-lg font-bold text-[#0b1f3a]">{c.label}</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-3 mt-3">
                      {list.map(b => (
                        <Link key={b.slug} to={`/brand/${b.slug}`} className="group bg-[#f5f5f7] rounded-xl overflow-hidden hover:opacity-90 transition-opacity">
                          <div className="aspect-square bg-white flex items-center justify-center overflow-hidden">
                            <img src={b.image} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                          </div>
                          <div className="px-3 py-2">
                            <p className="text-sm font-semibold text-gray-900 group-hover:text-[#9B0620] transition-colors">{b.name}</p>
                            <p className="text-[11px] text-gray-500 leading-snug">{b.stores.join(', ')}</p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </section>
                )
              })}
            </>
          ) : (
            <p className="text-sm text-gray-400 animate-pulse mt-5">Loading…</p>
          )}
        </div>
      </main>
      <Footer />
    </div>
  )
}
