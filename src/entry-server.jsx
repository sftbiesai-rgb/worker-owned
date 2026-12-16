import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import App from './App.jsx'
import { setPageData } from './lib/pageData.js'

export function render(url, pageData = null) {
  setPageData(pageData)
  return renderToString(
    <StaticRouter location={url}>
      <App />
    </StaticRouter>
  )
}
