// Data baked into a prerendered page, so its products are in the HTML for
// search engines and the first paint, not fetched after load.
// The prerender calls setPageData before rendering and writes the same data
// into the page as window.__PAGE_DATA__ for hydration.
let ssrData = null

export function setPageData(data) {
  ssrData = data
}

export function getPageData(path) {
  const d = typeof window === 'undefined' ? ssrData : window.__PAGE_DATA__
  return d && d.path === path ? d.data : null
}
