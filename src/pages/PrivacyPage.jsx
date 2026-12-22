import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Footer from '../components/Footer'

// Keep the extension part in step with extension/lib/counts.js
function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  )
}

export default function PrivacyPage() {
  useEffect(() => {
    document.title = 'Privacy | Worker Owned'
    const canonical = 'https://www.workerowned.info/privacy'
    document.querySelector('meta[name="description"]')?.setAttribute('content',
      'What workerowned.info and the Worker Owned browser extension send and keep, and how to turn it off.')
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical)
  }, [])

  return (
    <div className="bg-[#eaeded] text-gray-800 font-sans flex flex-col min-h-[70vh]">
      <main className="flex-1 max-w-xl mx-auto w-full px-4 sm:px-5 py-5">
        <div className="bg-white rounded-md border border-gray-200 shadow-sm w-full px-6 py-8 space-y-6 text-sm text-gray-700 leading-relaxed">
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 mb-2">Privacy</h1>
            <p className="text-gray-500">No accounts, no ads, and we don't sell your information.</p>
          </div>

          <Section title="This website">
            <p>We count page visits with Vercel Web Analytics, which doesn't use cookies. If you fill in a form, we get what you typed, through a service called Formspree.</p>
            <p>Links to stores take you to their own sites, which have their own privacy policies. Some product photos load straight from those stores.</p>
          </Section>

          <Section title="The browser extension: finding matches">
            <p>On a product page, the extension sends a few search words from the product's name and brand to workerowned.info, the same as typing them into our search box. If you turn on purpose-owned shops, the same words also go to our sister site, purposeowned.vercel.app. On Google Shopping, it uses the words you searched for. It doesn't send the address of the page you're on.</p>
            <p>When a page that looks like part of a store opens, it may also send an empty request that wakes up our search server, so results come faster. That request says nothing about the page.</p>
            <p>Recent results are saved on your own computer so it doesn't have to search again. When the extension is set to Off, it doesn't look at pages at all.</p>
          </Section>

          <Section title="The browser extension: anonymous counts">
            <p>To see whether the extension is useful, it sends us totals for each day you use it:</p>
            <ul className="space-y-1 list-disc list-inside">
              <li>How many product pages it checked</li>
              <li>How many matches it found, for the same item and for similar items, at worker-owned and at purpose-owned shops</li>
              <li>How many of those matches you clicked</li>
              <li>Whether it was set to On or Silent</li>
              <li>Which kinds of shop it searches (worker-owned, purpose-owned, local)</li>
            </ul>
            <p>The totals don't include what the products were, which sites you were on, or any ID for you. We add them to everyone else's, so we can't tell which ones were yours.</p>
            <p><strong>To turn this off,</strong> click the extension's icon and uncheck "Share anonymous counts". If the icon opens a match instead, do it from any page that isn't a product. Everything else keeps working, and totals that haven't been sent are deleted.</p>
          </Section>

          <Section title="Hosting">
            <p>Like any website, our hosting company, Vercel, can see the internet (IP) address that visits and searches come from. We don't save those addresses with the counts.</p>
          </Section>

          <p>Questions? <Link to="/contact" className="text-[#003580] hover:text-[#002660] font-medium">Get in touch</Link>.</p>
          <p className="text-xs text-gray-500">Last updated December 13, 2026</p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
