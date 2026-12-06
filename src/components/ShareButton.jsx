import { useState } from 'react'
import { Share2 } from 'lucide-react'

// Phones get the system share sheet (Facebook, Messages, etc.). Desktops
// without one get Facebook's share dialog, which needs no account on our end.
export default function ShareButton({ title, className = '', light = false }) {
  const [copied, setCopied] = useState(false)

  const share = async () => {
    const url = window.location.href.split('#')[0]
    if (navigator.share) {
      try { await navigator.share({ title, url }) } catch { /* closed the sheet */ }
      return
    }
    const fb = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
    const win = window.open(fb, 'share', 'width=600,height=520')
    if (!win && navigator.clipboard) {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const colors = light
    ? 'bg-white/15 text-white hover:bg-white/25 border-white/30'
    : 'bg-white text-[#003580] hover:bg-[#f5f5f7] border-gray-300'

  return (
    <button
      type="button"
      onClick={share}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${colors} ${className}`}
    >
      <Share2 size={15} aria-hidden="true" />
      {copied ? 'Link copied' : 'Share'}
    </button>
  )
}
