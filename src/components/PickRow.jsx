import { Link } from 'react-router-dom'
import { SECTION_SLUGS } from '../lib/categories'
import { slugify, faviconUrl, displayTitle, formatPrice } from '../lib/utils'
import ProductImage from './ProductImage'

// Short category names for the "More ..." link
const MORE_LABELS = {
  'Media & Publishing': 'media',
  'Food & Pantry': 'food',
  'Home Goods & Services': 'home goods',
  'Beer & Brewing': 'beer',
  'Tech & Software': 'tech',
  'Sporting Goods & Outdoors': 'sporting goods',
}

// One pick, on the homepage and /picks pages: whole photo on the left, details on the right
export default function PickRow({ product: p, showMore = true }) {
  const { name } = displayTitle(p)
  const slug = SECTION_SLUGS[p.site_section]
  const icon = faviconUrl(p.store_url)
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3.5 items-start py-3.5 first:pt-0 last:pb-0">
      <a href={p.url} target="_blank" rel="noopener" tabIndex={-1} aria-hidden="true" className="block h-28 xl:h-32 hover:opacity-90 transition-opacity">
        <ProductImage src={p.image} alt={p.title} productUrl={p.url} contain />
      </a>
      <div className="min-w-0">
        <a href={p.url} target="_blank" rel="noopener" className="text-sm leading-snug text-gray-900 hover:text-[#9B0620] transition-colors line-clamp-2">{name}</a>
        {p.price && <p className="text-base font-bold text-gray-900 mt-0.5">{formatPrice(p.price)}</p>}
        {p.store_name && (
          <Link to={`/store/${slugify(p.store_name)}`} className="flex items-center gap-1.5 text-xs text-gray-600 hover:text-[#9B0620] transition-colors mt-0.5">
            {icon && <img src={icon} alt="" className="w-3.5 h-3.5 shrink-0" loading="lazy" />}
            <span className="min-w-0">{p.store_name}</span>
          </Link>
        )}
        {showMore && slug && (
          <Link to={`/${slug}`} className="inline-block text-xs text-[#003580] hover:text-[#9B0620] transition-colors mt-0.5">
            More {MORE_LABELS[p.site_section] || p.site_section.toLowerCase()}
          </Link>
        )}
      </div>
    </div>
  )
}
