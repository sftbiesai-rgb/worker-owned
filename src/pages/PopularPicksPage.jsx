import { useState, useEffect } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import { SECTIONS, hasPopularPicks, mixSmallMakers } from '../lib/categories'
import CategoryTabs from '../components/CategoryTabs'
import ProductCard from '../components/ProductCard'
import Footer from '../components/Footer'
import { dataUrl } from '../lib/dataUrl'

// Curated picks for one category (edit them in scripts/featured-picks.mjs)
export default function PopularPicksPage() {
  const { category } = useParams()
  const section = SECTIONS.find(s => s.slug === category)
  const [featured, setFeatured] = useState(null)

  useEffect(() => {
    fetch(dataUrl('featured-categories.json'))
      .then(r => r.json())
      .then(setFeatured)
      .catch(() => setFeatured({}))
  }, [])

  useEffect(() => {
    if (!section) return
    // Keep in sync with the popular picks routes in scripts/prerender.mjs
    const title = `Popular Picks: ${section.label} | Worker Owned Marketplace`
    const desc = `Popular ${section.label.toLowerCase()} picks from worker cooperatives and employee-owned companies.`
    const canonical = `https://www.workerowned.info/${section.slug}/popular`
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute('content', desc)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', desc)
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', title)
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', desc)
  }, [section])

  if (!section) return <Navigate to="/" replace />
  if (!hasPopularPicks(category)) return <Navigate to={`/${category}`} replace />

  const picks = mixSmallMakers(featured?.[category] || [])

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">
        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-6 mb-3">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 text-center">{section.label}: Popular Picks</h1>
        </div>

        <CategoryTabs category={category} active="popular" />

        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-5">
          {picks.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {picks.map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          ) : (
            <p className="text-sm text-gray-500 text-center py-4">{featured ? 'No picks right now.' : 'Loading…'}</p>
          )}
        </div>

        <div className="mt-3 text-center">
          <Link to={`/${category}`} className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
            &larr; All {section.label} products
          </Link>
        </div>
      </main>

      <Footer showSources />
    </div>
  )
}
