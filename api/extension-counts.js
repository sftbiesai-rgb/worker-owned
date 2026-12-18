// Receives the browser extension's anonymous daily totals and adds them to
// one running total per day. Nothing about the sender is stored.
// Needs a Redis database connected to the Vercel project (Upstash, from
// Vercel's Storage tab), which sets the two variables below. Without it this
// answers 503 and the extension holds on to its totals and tries again.
// Read the numbers with: node scripts/extension-stats.mjs
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN

const FIELDS = ['checked', 'green', 'orange', 'greenClicks', 'orangeClicks',
  'purposeGreen', 'purposeOrange', 'purposeGreenClicks', 'purposeOrangeClicks']
// Which kinds of shop the extension searches (older versions don't say: worker)
const SOURCES = ['worker', 'worker+purpose', 'worker+local', 'worker+purpose+local', 'purpose', 'purpose+local', 'local']
const MAX = 2000 // more product pages than anyone opens in a day
const DAY = 24 * 60 * 60 * 1000

// The report as clean numbers, or null if it isn't one the extension would send
function parse(body) {
  if (!body || typeof body !== 'object') return null
  const { day, mode } = body
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !['on', 'silent'].includes(mode)) return null
  const age = Date.now() - Date.parse(day)
  if (!(age > -DAY && age < 10 * DAY)) return null
  const n = {}
  for (const f of FIELDS) {
    n[f] = body[f] ?? 0
    if (!Number.isInteger(n[f]) || n[f] < 0 || n[f] > MAX) return null
  }
  if (n.green + n.orange > n.checked || n.purposeGreen + n.purposeOrange > n.checked) return null
  const sources = body.sources ?? 'worker'
  if (!SOURCES.includes(sources)) return null
  return { day, mode, sources, n }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).end()
  let report = null
  try { report = parse(req.body) } catch { /* not JSON */ }
  if (!report) return res.status(400).end()
  if (!url || !token) return res.status(503).end()

  const key = 'ext:' + report.day
  const commands = [
    ['HINCRBY', key, 'reports', 1],
    ['HINCRBY', key, 'mode_' + report.mode, 1],
    ['HINCRBY', key, 'sources_' + report.sources.replace(/\+/g, '_'), 1],
    ...FIELDS.filter(f => report.n[f]).map(f => ['HINCRBY', key, f, report.n[f]]),
  ]
  try {
    // multi-exec: all of it is added or none, so a retry can't count twice
    const r = await fetch(`${url}/multi-exec`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(5000),
    })
    if (!r.ok) throw new Error('redis ' + r.status)
    res.status(204).end()
  } catch (e) {
    console.error('extension-counts:', e.message)
    res.status(503).end()
  }
}
