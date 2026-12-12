import { useState } from 'react'
import { thumbUrl } from '../lib/utils'

// Product photo. Saved image URLs go stale when a store re-uploads its photos
// (Shopify deletes the old files), so a failed image asks
// /api/product-image for the product's current photo once. If that fails
// too, or there is no photo at all, show the title on a plain tile instead
// of a broken-image message.
const SHOPIFY_PRODUCT = /\/products\/[^/?#]+/

export function ImagePlaceholder({ title }) {
  return (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-200 px-3 text-center">
      <span className="text-[11px] font-semibold text-gray-500 leading-snug line-clamp-4">{title}</span>
    </div>
  )
}

export default function ProductImage({ src, alt, productUrl, contain = false }) {
  const [stage, setStage] = useState(src ? 'saved' : 'none')
  if (stage === 'none') return <ImagePlaceholder title={alt} />
  const url = stage === 'saved'
    ? thumbUrl(src)
    : `/api/product-image?url=${encodeURIComponent(productUrl)}`
  const onError = () => {
    if (stage === 'saved' && productUrl && SHOPIFY_PRODUCT.test(productUrl)) setStage('fresh')
    else setStage('none')
  }
  return <img key={stage} src={url} alt={alt} className={`w-full h-full ${contain ? 'object-contain' : 'object-cover'}`} loading="lazy" onError={onError} />
}
