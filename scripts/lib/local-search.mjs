// Runs both sites' search on this computer, so the extension tests don't send
// thousands of searches to Vercel (that used up the free plan's server time in
// December 2026). It is the sites' own code, api/search.js and
// purposeowned/site/api/search.js, on the product data in this folder.
//
// A test only has to import this file: its searches then go to the local copy,
// which starts on the first search and stops with the test. Tests that run the
// extension in Chrome also call useLocalSearch(serviceWorker).
//
//   WO_LIVE=1 node scripts/test-extension-....mjs   # the live sites instead

import { fork } from 'child_process'
import { createServer } from 'http'
import { existsSync, readFileSync, statSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const self = fileURLToPath(import.meta.url)
const root = resolve(dirname(self), '../..')
const SITES = {
  'https://www.workerowned.info': { name: 'worker', api: 'api/search.js' },
  'https://purposeowned.vercel.app': { name: 'purpose', api: 'purposeowned/site/api/search.js' },
}
const MAP = '/data/category-map.json'
const live = !!process.env.WO_LIVE

// --- in the test ---

const started = {}
// Starts one site's search (once) and gives its port
function start(site) {
  return started[site] ||= new Promise((done, fail) => {
    const child = fork(self, ['--serve', SITES[site].api], { cwd: root, execArgv: [] })
    child.once('message', ({ port }) => {
      // Don't keep a finished test running
      child.unref(); child.channel?.unref()
      done(port)
    })
    child.once('error', fail)
    child.once('exit', () => fail(new Error(`local ${SITES[site].name} search did not start, see above`)))
  })
}
const siteOf = (url) => Object.keys(SITES).find(s => url.startsWith(s + '/api/search?') || url === s + MAP)

if (!live && process.argv[2] !== '--serve') {
  const real = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    const site = siteOf(String(url))
    if (!site) return real(url, opts)
    let port
    try { port = await start(site) } catch (e) {
      // Tests may count a failed search as "nothing found": stop instead
      console.error(e.message)
      process.exit(1)
    }
    // A test's time limit was set before the search started up: leave it out
    return real(String(url).replace(site, `http://127.0.0.1:${port}`), { ...opts, signal: undefined })
  }
}

// The same inside the extension. Call before the test changes the service
// worker's fetch itself. "localhost", because the tests block 127.0.0.1 to
// stay out of the test log.
export async function useLocalSearch(serviceWorker) {
  if (live) return
  const to = Object.fromEntries(await Promise.all(Object.keys(SITES).map(async s => [s, `http://localhost:${await start(s)}`])))
  await serviceWorker.evaluate((to, MAP) => {
    const real = globalThis.fetch
    globalThis.fetch = (url, opts) => {
      const u = String(url)
      const site = Object.keys(to).find(s => u.startsWith(s + '/api/search?') || u === s + MAP)
      return real(site ? u.replace(site, to[site]) : url, opts)
    }
  }, to, MAP)
}

// --- the local search itself, in its own process ---

if (process.argv[2] === '--serve' && process.send) {
  const api = process.argv[3]
  process.on('disconnect', () => process.exit(0))
  if (api === 'api/search.js') {
    const time = (f) => statSync(resolve(root, f)).mtimeMs
    const index = 'api/_data/search-index.v8'
    if (!existsSync(resolve(root, index)) || ['public/data/search.json', 'src/lib/search.js'].some(f => time(f) > time(index))) {
      console.error('The search index is missing or older than the products. Run: node scripts/build-search-index.mjs')
      process.exit(1)
    }
  }
  const { default: handler } = await import(pathToFileURL(resolve(root, api)))
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    res.setHeader('Access-Control-Allow-Origin', '*')
    if (url.pathname === MAP) return res.end(readFileSync(resolve(root, 'public' + MAP)))
    // The parts of Vercel's request and response that the handlers use
    res.status = (code) => { res.statusCode = code; return res }
    res.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
    req.query = Object.fromEntries(url.searchParams)
    try { handler(req, res) } catch (e) { console.error(e); res.status(500).end() }
  })
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }))
}
