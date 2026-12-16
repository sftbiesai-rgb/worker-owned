import { Link } from 'react-router-dom'

// Site-wide footer (design #1): dark band with the no-commission note, links
// and, on directory pages, where the listings come from.
export default function Footer({ showSources = false }) {
  const link = 'hover:text-white hover:underline transition-colors'
  return (
    <footer className="mt-6 bg-[#0b1f3a] text-[#c9d1e0] text-xs">
      <div className="max-w-[1600px] mx-auto px-4 py-6 text-center space-y-3">
        <p>Results are links to company sites. We don't sell anything or earn a commission.</p>
        <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
          <Link to="/submit" className={link}>Submit a business</Link>
          <Link to="/companies" className={link}>All companies</Link>
          <Link to="/brands" className={link}>Brands</Link>
          <Link to="/guides/alternatives" className={link}>Alternatives guide</Link>
          <Link to="/guides/what-is-a-worker-cooperative" className={link}>What is a worker co-op?</Link>
          <Link to="/faq" className={link}>FAQ</Link>
          <Link to="/privacy" className={link}>Privacy</Link>
          <Link to="/contact" className={link}>Contact</Link>
        </nav>
        {showSources && (
          <p className="text-[#8f9bb3]">
            Sources: <a href="https://www.usworker.coop/directory/" target="_blank" rel="noopener" className={link}>USFWC</a>, <a href="https://institute.coop" target="_blank" rel="noopener" className={link}>DAWI</a>, <a href="https://nycworker.coop" target="_blank" rel="noopener" className={link}>NYC NOWC</a>, regional co-op networks
          </p>
        )}
      </div>
    </footer>
  )
}
