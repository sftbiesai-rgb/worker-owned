import { Link } from 'react-router-dom'
import { hasPopularPicks } from '../lib/categories'

// PRODUCTS | DIRECTORY | POPULAR PICKS bar on every category page
export default function CategoryTabs({ category, active }) {
  const tabs = [
    { key: 'products', label: 'Products', to: `/${category}` },
    { key: 'directory', label: 'Directory', to: `/${category}/directory` },
    ...(hasPopularPicks(category) ? [{ key: 'popular', label: 'Popular Picks', to: `/${category}/popular` }] : []),
  ]
  return (
    <nav aria-label="Category views" className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-2 sm:px-4 py-3 mb-3 flex justify-center items-center text-[11px] min-[360px]:text-[13px] sm:text-sm font-bold uppercase tracking-wide whitespace-nowrap">
      {tabs.map((t, i) => (
        <span key={t.key} className="flex items-center">
          {i > 0 && <span className="text-gray-300 mx-2">|</span>}
          {t.key === active
            ? <span aria-current="page" className="text-[#9B0620]">{t.label}</span>
            : <Link to={t.to} className="text-[#003580] hover:text-[#9B0620] transition-colors">{t.label}</Link>}
        </span>
      ))}
    </nav>
  )
}
