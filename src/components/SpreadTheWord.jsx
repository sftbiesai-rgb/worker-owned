import { useState } from 'react'

// "Tell your friends" box with X, Facebook and Instagram links. X and
// Facebook have share pages; Instagram has no way to share a link from the
// web, so that button copies the link to paste into a story or post.
const SITE = 'https://www.workerowned.info/'
const TEXT = 'Shop worker and employee owned businesses online:'

const icons = {
  x: 'M18.9 1.2h3.7l-8 9.2 9.4 12.4h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L.1 1.2h7.6l5.2 6.9 6-6.9Zm-1.3 19.5h2L6.5 3.2H4.3l13.3 17.5Z',
  facebook: 'M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07Z',
  instagram: 'M12 2.16c3.2 0 3.58.01 4.85.07 3.25.15 4.77 1.69 4.92 4.92.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.15 3.23-1.66 4.77-4.92 4.92-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-3.26-.15-4.77-1.7-4.92-4.92-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85C2.38 3.92 3.9 2.38 7.15 2.23 8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 2.7.27.27 2.69.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.2 4.36 2.62 6.78 6.98 6.98C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c4.35-.2 6.78-2.62 6.98-6.98.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.2-4.35-2.62-6.78-6.98-6.98C15.67.01 15.26 0 12 0Zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.41-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88Z',
}

const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={icons[name]} /></svg>
)

export default function SpreadTheWord({ className = '', center = false, dark = false }) {
  const [copied, setCopied] = useState(false)

  const copyForInstagram = async () => {
    try { await navigator.clipboard.writeText(SITE) } catch { /* no clipboard */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  // dark: on the navy site header
  const btn = dark
    ? 'inline-flex items-center justify-center w-6 h-6 rounded-full border border-white/40 text-white hover:border-white hover:bg-white/10 transition-colors'
    : 'inline-flex items-center justify-center w-7 h-7 rounded-full bg-white border border-gray-200 text-[#003580] hover:border-[#003580] hover:text-[#9B0620] transition-colors'
  const box = dark ? 'rounded-lg border border-white/30 px-2.5 py-1.5' : 'rounded-xl border border-gray-200 bg-[#f5f5f7] px-3 py-2'
  const textColor = dark ? 'text-[11px] text-white' : 'text-xs text-[#003580]'

  return (
    <div className={`${box} ${className}`}>
      <p className={`${textColor} leading-snug mb-1.5 ${center ? 'text-center' : ''}`}>
        <strong>Tell your friends:</strong> {copied ? 'link copied, paste it in your story or post!' : 'the site is free! Help us grow it by sharing.'}
      </p>
      <div className={`flex gap-1.5 ${center ? 'justify-center' : ''}`}>
        <a className={btn} href={`https://x.com/intent/post?text=${encodeURIComponent(TEXT)}&url=${encodeURIComponent(SITE)}`} target="_blank" rel="noopener" aria-label="Share on X (Twitter)" title="Share on X (Twitter)"><Icon name="x" /></a>
        <a className={btn} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITE)}`} target="_blank" rel="noopener" aria-label="Share on Facebook" title="Share on Facebook"><Icon name="facebook" /></a>
        <button type="button" className={btn} onClick={copyForInstagram} aria-label="Copy link for Instagram" title="Copy link for Instagram"><Icon name="instagram" /></button>
      </div>
    </div>
  )
}
