import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import marketplaceData from '../data/marketplace.json'
import { slugify, faviconUrl } from '../lib/utils'
import Footer from '../components/Footer'
import ShareButton from '../components/ShareButton'

// Hand-picked stores for the Amazon alternative section, biggest catalogs first,
// covering the categories people most often buy on Amazon
const AMAZON_PICKS = [
  { name: 'Scheels All Sports', product: 'Outdoor gear, fitness, apparel, and footwear.', detail: '100% employee-owned, 100,000+ products online.' },
  { name: 'Bull Moose', product: 'Vinyl, CDs, movies, video games, and books.', detail: '100% employee-owned, new and used.' },
  { name: 'Zia Records', product: 'Records, CDs, movies, books, and merch.', detail: 'Employee-owned record store chain.' },
  { name: 'Microcosm Publishing', product: 'Books, zines, stickers, and patches.', detail: 'Worker-owned indie publisher in Portland.' },
  { name: 'Thrifty White Pharmacy', product: 'Vitamins, OTC medicine, and health products.', detail: '100% employee-owned since 1952.' },
  { name: 'Mast General Store', product: 'Outdoor clothing, toys, candy, and housewares.', detail: 'Employee-owned general store since 1995.' },
  { name: 'Tradehome Shoes', product: 'Shoes and boots for the whole family.', detail: '100% employee-owned since 2014.' },
  { name: 'Gardener\'s Supply Company', product: 'Garden tools, planters, seeds, and outdoor decor.', detail: 'Employee-owned since 1986.' },
  { name: 'Landry\'s Bicycles', product: 'Bike parts, accessories, and gear.', detail: '100% employee-owned since 2022.' },
  { name: 'King Arthur Baking Company', product: 'Flours, baking mixes, and kitchen tools.', detail: '100% employee-owned since 2004.' },
  { name: 'Equal Exchange', product: 'Coffee, tea, chocolate, and pantry staples.', detail: 'Pioneer worker co-op since 1986.' },
  { name: 'Dansko', product: 'Clogs and comfort footwear.', detail: '100% employee-owned since 2012.' },
]

const ALTERNATIVES = [
  {
    instead: 'Amazon',
    why: 'Sporting goods, music, books, pharmacy, shoes, garden, and groceries. These worker-owned and employee-owned stores sell the same things and ship nationwide.',
    picks: AMAZON_PICKS,
  },
  {
    instead: 'Etsy',
    why: 'Etsy takes up to 15% in fees from makers. These worker-owned shops sell handmade goods directly, keeping 100% of the sale.',
    picks: [
      { name: 'Artisans Cooperative', product: 'Handmade ceramics, jewelry, textiles, and art.', detail: 'A co-op marketplace built by the makers themselves.' },
      { name: 'Justseeds Artists\' Cooperative', product: 'Art prints, posters, and social movement graphics.', detail: 'Worker-owned artist collective since 1998.' },
      { name: 'Green Mountain Spinnery', product: 'Yarn and fiber arts supplies.', detail: 'Worker-owned mill in Vermont since 1981.' },
      { name: 'Soft Star Shoes', product: 'Handcrafted shoes and sandals.', detail: 'Worker-owned, made by hand in Oregon.' },
      { name: 'Trama Textiles', product: 'Handwoven textiles and clothing.', detail: 'Women-owned weaving cooperative in Guatemala.' },
      { name: 'Golden Artist Colors', product: 'Artist paints and supplies.', detail: 'Employee-owned manufacturer in New York.' },
      { name: 'Wood Shop Workers Co-op', product: 'Custom furniture and woodworking.', detail: 'Worker-owned shop in Brooklyn.' },
      { name: 'Microcosm Publishing', product: 'Books, zines, patches, and stickers.', detail: 'Worker-owned indie publisher in Portland.' },
    ],
  },
  {
    instead: 'Spotify',
    why: 'These worker-owned platforms let you support musicians directly.',
    picks: [
      { name: 'Mirlo', product: 'Music downloads and streaming.', detail: 'Worker-owned platform where artists set their own prices.' },
      { name: 'Subvert', product: 'Music marketplace for records and digital downloads.', detail: 'Multi-stakeholder co-op connecting fans to artists.' },
      { name: 'Catalytic Sound', product: 'Experimental and improvised music recordings.', detail: 'Artist-owned cooperative label.' },
    ],
  },
  {
    instead: 'Audible',
    why: 'Audible is Amazon. Libro.fm is 100% employee-owned and splits profits with an independent bookstore you choose.',
    picks: [
      { name: 'Libro.fm', product: 'DRM-free audiobooks from a catalog of 600,000+ titles.', detail: '100% employee-owned, B Corp. 28% of revenue stays local vs 4% with Amazon.' },
    ],
  },
  {
    instead: 'Corporate News',
    why: 'These media outlets are owned by the journalists and writers who produce them.',
    picks: [
      { name: 'Defector', product: 'Sports and culture journalism.', detail: 'Worker-owned since the staff walked out of Deadspin in 2020.' },
      { name: '404 Media', product: 'Investigative tech and internet journalism.', detail: 'Worker-owned by former Motherboard reporters.' },
      { name: 'Aftermath', product: 'Video game journalism and criticism.', detail: 'Worker-owned, independent, no ads.' },
      { name: 'Hell Gate', product: 'New York City local news.', detail: 'Worker-owned newsroom covering NYC.' },
      { name: 'The Colorado Sun', product: 'Statewide news and investigative reporting.', detail: 'Journalist-owned, nonprofit.' },
      { name: 'Racket MN', product: 'Minneapolis arts, culture, and local news.', detail: 'Worker-owned local media.' },
      { name: 'Means TV', product: 'Streaming video and documentaries.', detail: 'Worker-owned streaming service.' },
      { name: 'Maximum Fun', product: 'Podcast network with dozens of shows.', detail: 'Employee-owned since 2023.' },
    ],
  },
]

function AlternativesPage() {
  const { hash } = useLocation()

  useEffect(() => {
    document.title = 'Worker-Owned Alternatives to Amazon, Etsy & More | Worker Owned Marketplace'
    document.querySelector('meta[name="description"]')?.setAttribute('content',
      'Skip Amazon and Etsy. Shop worker-owned and employee-owned stores for outdoor gear, music, books, shoes, pharmacy, groceries, and more. Every purchase supports worker ownership.')
    const canonical = 'https://www.workerowned.info/guides/alternatives'
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
  }, [])

  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1))
      if (el) el.scrollIntoView({ behavior: 'smooth' })
    }
  }, [hash])

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-gray-800 font-sans flex flex-col">
      <main className="flex-1 max-w-xl mx-auto w-full px-5 py-8 flex flex-col">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm w-full px-6 py-8">

          <div className="flex items-center justify-center gap-3 mb-2">
            <img src="/logo-marketplace.png" alt="" width="48" height="48" className="shrink-0" />
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Worker-Owned Alternatives</h1>
          </div>
          <p className="text-center text-sm text-gray-500 mb-4">
            Same products you already buy, from businesses owned by the people who make them.
          </p>
          <div className="text-center mb-8">
            <ShareButton title="Worker-owned alternatives to Amazon, Etsy and more" />
          </div>

          {ALTERNATIVES.map(alt => {
            let stores
            let pickData = {}
            if (alt.picks) {
              // Use hand-picked stores for variety
              stores = alt.picks
                .map(pick => {
                  const store = marketplaceData.find(s => s.name === pick.name)
                  if (store) pickData[store.id] = pick
                  return store
                })
                .filter(Boolean)
            } else {
              // Pick evenly from each category
              const seen = new Set()
              const perCategory = Math.max(2, Math.floor(8 / alt.categories.length))
              stores = []
              alt.categories.forEach(cat => {
                const catStores = marketplaceData.filter(s => s.site_section === cat.section && !seen.has(s.url))
                catStores.slice(0, perCategory).forEach(s => {
                  seen.add(s.url)
                  stores.push(s)
                })
              })
            }

            return (
              <div key={alt.instead} id={alt.instead.toLowerCase().replace(/\s+/g, '-')} className="mb-8">
                <h2 className="text-lg font-bold text-gray-900 mb-1">Instead of {alt.instead}</h2>
                <p className="text-sm text-gray-500 mb-3">{alt.why}</p>

                <div className="space-y-1.5">
                  {stores.slice(0, 12).map(store => (
                    <div key={store.id} className="bg-[#f5f5f7] rounded-xl px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/store/${slugify(store.name)}`}
                          className="font-semibold text-sm text-[#003580] hover:text-[#002660] transition-colors truncate flex items-center gap-1.5"
                        >
                          {faviconUrl(store.url) && <img src={faviconUrl(store.url)} alt="" className="w-4 h-4 shrink-0" loading="lazy" />}
                          {store.name}
                        </Link>
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 bg-blue-50 text-[#003580]">
                          {store.ownership_type}
                        </span>
                      </div>
                      {pickData[store.id] ? (
                        <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2">
                          <span className="font-semibold text-gray-600">{pickData[store.id].product}</span>{' '}
                          {pickData[store.id].detail}
                        </p>
                      ) : store.notes ? (
                        <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2">{store.notes}</p>
                      ) : null}
                    </div>
                  ))}
                </div>

                {alt.categories && stores.length > 8 && (
                  <Link
                    to={`/${slugify(alt.categories[0].section)}`}
                    className="inline-block mt-2 text-xs text-[#003580] hover:text-[#002660] font-medium"
                  >
                    View all {stores.length} stores &rarr;
                  </Link>
                )}
                {alt.picks && (
                  <Link
                    to="/companies"
                    className="inline-block mt-2 text-xs text-[#003580] hover:text-[#002660] font-medium"
                  >
                    Browse all companies &rarr;
                  </Link>
                )}
              </div>
            )
          })}

          <div className="border-t border-gray-100 pt-6 mt-4">
            <h2 className="text-lg font-bold text-gray-900 mb-2">Why shop worker-owned?</h2>
            <ul className="space-y-2 text-sm text-gray-600">
              <li><strong>Workers keep the profits.</strong> At a co-op, revenue is shared among the people who do the work.</li>
              <li><strong>Better wages, better conditions.</strong> Worker-owners set their own pay and working conditions together.</li>
              <li><strong>Same products, different model.</strong> These co-ops sell the same coffee, books, and clothing you already buy. The difference is where the money goes.</li>
              <li><strong>Local and sustainable.</strong> Most worker co-ops are small, community-rooted businesses.</li>
            </ul>
          </div>
        </div>

        <div className="mt-3 flex justify-center gap-4">
          <Link to="/" className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
            &larr; Search all products
          </Link>
          <Link to="/guides/what-is-a-worker-cooperative" className="text-sm text-[#003580] hover:text-[#9B0620] transition-colors font-medium">
            What is a co-op? &rarr;
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  )
}

export default AlternativesPage
