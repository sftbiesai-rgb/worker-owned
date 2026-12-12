import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { SECTIONS } from '../lib/categories'
import SpreadTheWord from './SpreadTheWord'

// Site-wide header (design #1): navy bar with the logo, product search and,
// on desktop, the Tell your friends and Quick Tool boxes; then a strip of
// category links. Search always runs on the homepage (/?q=...&cat=...).
export default function SiteHeader() {
  const location = useLocation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const onHome = location.pathname === '/'
  const q0 = onHome ? params.get('q') || '' : ''
  // Like the old homepage box: a new search starts from All categories
  // unless one is picked here (the results sidebar sets its own filter)
  const cat0 = ''

  // The form is uncontrolled and keyed by the URL, so back/forward and
  // category links reset it to match the page
  const submit = (e) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const q = String(form.get('q') || '').trim()
    const cat = String(form.get('cat') || '')
    const next = new URLSearchParams()
    if (q) next.set('q', q)
    if (cat) next.set('cat', cat)
    navigate(next.toString() ? `/?${next}` : '/')
  }

  const activeSlug = location.pathname.split('/')[1]

  return (
    <header className="text-white">
      <div className="bg-[#0b1f3a]">
        <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap lg:flex-nowrap items-center gap-x-4 gap-y-2">
          <Link to="/" className="flex items-center gap-2 shrink-0 rounded px-1 py-0.5 hover:opacity-90 transition-opacity">
            <span className="bg-white rounded-lg p-1 shrink-0"><img src="/logo-marketplace.png" alt="" width="32" height="32" className="block h-8 w-auto" /></span>
            <span className="leading-tight">
              <span className="block text-lg font-bold tracking-tight">Worker Owned</span>
              <span className="block text-[11px] text-white/75">Market Place</span>
            </span>
          </Link>

          <form key={location.pathname + location.search} onSubmit={submit} role="search" className="order-3 lg:order-none basis-full lg:basis-auto flex-1 flex min-w-0 rounded-md overflow-hidden focus-within:ring-2 focus-within:ring-[#f0b44c]">
            <select
              name="cat"
              defaultValue={cat0}
              aria-label="Category"
              className="bg-[#e6e6e6] text-gray-700 text-xs px-2 outline-none cursor-pointer max-w-[38%] sm:max-w-none"
            >
              <option value="">All</option>
              {SECTIONS.map(s => <option key={s.slug} value={s.sectionName}>{s.label}</option>)}
            </select>
            <input
              type="text"
              name="q"
              defaultValue={q0}
              onFocus={() => window.dispatchEvent(new Event('wo:search-focus'))}
              placeholder="Search products or stores…"
              aria-label="Search products or stores"
              className="flex-1 min-w-0 px-3 py-2.5 text-sm text-gray-900 bg-white outline-none"
            />
            <button type="submit" aria-label="Search" className="bg-[#9B0620] hover:bg-[#7d0519] px-4 transition-colors">
              <Search size={18} />
            </button>
          </form>

          <div className="hidden lg:flex items-stretch gap-2 shrink-0">
            <SpreadTheWord dark className="max-w-[230px]" />
            <Link to="/coffee" className="flex items-center gap-2 max-w-[220px] rounded-lg border border-white/30 px-2.5 py-1.5 hover:border-white transition-colors">
                            <span className="text-[11px] leading-snug"><strong>Quick Tool:</strong> worker owned coffee shops, bars, restaurants, and groceries near you!</span>
            </Link>
          </div>
        </div>
      </div>

      <nav aria-label="Categories" className="bg-[#1b355c]">
        <div className="max-w-[1600px] mx-auto px-4 flex gap-x-1 overflow-x-auto whitespace-nowrap text-[13px] lg:block lg:overflow-visible lg:whitespace-normal lg:text-balance lg:py-1">
          <Link to="/" className={`px-2 py-2 lg:py-1 lg:inline-block lg:mr-1 whitespace-nowrap rounded-sm hover:bg-[#9B0620] transition-colors ${onHome ? 'font-bold' : ''}`}>All</Link>
          {SECTIONS.map(s => (
            <Link
              key={s.slug}
              to={`/${s.slug}`}
              className={`px-2 py-2 lg:py-1 lg:inline-block lg:mr-1 whitespace-nowrap rounded-sm hover:bg-[#9B0620] transition-colors ${activeSlug === s.slug ? 'font-bold underline underline-offset-4' : ''}`}
            >
              {s.label}
            </Link>
          ))}
          <Link to="/holiday-gifts" className={`px-2 py-2 lg:py-1 lg:inline-block lg:mr-1 whitespace-nowrap rounded-sm hover:bg-[#9B0620] transition-colors ${activeSlug === 'holiday-gifts' ? 'font-bold underline underline-offset-4' : ''}`}>🎁 Gift Guide</Link>
        </div>
      </nav>
    </header>
  )
}
