import { StrictMode } from 'react'
import { hydrateRoot, createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { inject } from '@vercel/analytics'
import './index.css'
import App from './App.jsx'

inject()

const rootEl = document.getElementById('root')
const app = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
)

// Prerendered HTML is reused only on the page it was built for. Addresses
// with no page of their own get the homepage's HTML (vercel.json rewrite);
// hydrating that on another route left two copies of the page.
const builtFor = rootEl.dataset.path
const here = location.pathname.replace(/\/$/, '') || '/'
if (rootEl.innerHTML.trim() && (!builtFor || builtFor === here)) {
  hydrateRoot(rootEl, app)
} else {
  rootEl.innerHTML = ''
  createRoot(rootEl).render(app)
}