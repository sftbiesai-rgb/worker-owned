import { useState, useEffect } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import { SECTIONS } from '../lib/categories'
import { PICK_GROUPS, picksTitle } from '../lib/picks'
import PickRow from '../components/PickRow'
import Footer from '../components/Footer'
import { dataUrl } from '../lib/dataUrl'

// 1 column on phones, 2 on tablets, 3 on laptops
function useColumnCount() {
  const [count, setCount] = useState(1)
  useEffect(() => {
    const two = window.matchMedia('(min-width: 640px)')
    const three = window.matchMedia('(min-width: 1280px)')
    const update = () => setCount(three.matches ? 3 : two.matches ? 2 : 1)
    update()
    two.addEventListener('change', update)
    three.addEventListener('change', update)
    return () => {
      two.removeEventListener('change', update)
      three.removeEventListener('change', update)
    }
  }, [])
  return count
}

// Put each category card in the shortest column so the columns end about even
// (a card's height is roughly its products plus one for the heading and link)
function toColumns(sections, count) {
  const columns = Array.from({ length: count }, () => ({ size: 0, cards: [] }))
  for (const s of sections) {
    const shortest = columns.reduce((a, b) => (b.size < a.size ? b : a))
    shortest.cards.push(s)
    shortest.size += s.products.length + 1
  }
  return columns.map(c => c.cards)
}

// Every item in one homepage pick group, divided by category
export default function PicksPage() {
  const { group: slug } = useParams()
  const group = PICK_GROUPS.find(g => g.slug === slug)
  const [items, setItems] = useState(null)
  const columnCount = useColumnCount()

  useEffect(() => {
    fetch(dataUrl('featured.json'))
      .then(r => r.json())
      .then(setItems)
      .catch(() => setItems([]))
  }, [])

  useEffect(() => {
    if (!group) return
    const title = picksTitle(group)
    const canonical = `https://www.workerowned.info/picks/${group.slug}`
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute('content', group.description)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', group.description)
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', title)
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', group.description)
  }, [group])

  if (!group) return <Navigate to="/" replace />

  const picks = (items || []).filter(p => p.pick === group.slug && p.available !== false)
  const sections = SECTIONS
    .map(s => ({ ...s, products: picks.filter(p => p.site_section === s.sectionName) }))
    .filter(s => s.products.length > 0)

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl lg:max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-4 sm:px-5 py-5 flex flex-col">
        <h1 className="text-2xl font-bold tracking-tight text-[#0b1f3a]">{group.allLabel}</h1>
        <nav aria-label="Pick groups" className="flex flex-wrap gap-x-5 gap-y-1 mt-1 mb-4 text-sm">
          {PICK_GROUPS.filter(g => g.slug !== group.slug).map(g => (
            <Link key={g.slug} to={`/picks/${g.slug}`} className="py-1 text-[#003580] hover:text-[#9B0620] transition-colors">{g.allLabel}</Link>
          ))}
        </nav>

        {sections.length > 0 ? (
          <div className="flex items-start gap-3 sm:gap-4">
            {toColumns(sections, columnCount).map((col, i) => (
              <div key={i} className="flex-1 min-w-0 space-y-3 sm:space-y-4">
                {col.map(s => (
                  <section key={s.slug} className="bg-white rounded-sm px-4.5 py-4">
                    <h2 className="text-xl font-bold tracking-tight text-[#0b1f3a] mb-3">{s.label}</h2>
                    <div className="divide-y divide-gray-200">
                      {s.products.map(p => <PickRow key={p.id} product={p} showMore={false} />)}
                    </div>
                    <Link to={`/${s.slug}`} className="inline-block pt-4 pb-0.5 text-sm font-semibold text-[#003580] hover:text-[#9B0620] transition-colors">
                      All {s.label}
                    </Link>
                  </section>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500 text-center py-8">{items ? 'No picks right now.' : 'Loading…'}</p>
        )}
      </main>

      <Footer showSources />
    </div>
  )
}
