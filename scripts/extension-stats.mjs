// Shows how much the browser extension is used, from its anonymous daily totals.
//   node scripts/extension-stats.mjs [days]     (default 30)
// Credentials live outside the repo in fair-share-calc/.env:
// KV_REST_API_URL and KV_REST_API_READ_ONLY_TOKEN (or KV_REST_API_TOKEN)
import { readFileSync } from 'fs'

const file = Object.fromEntries(readFileSync('/Applications/fair-share-calc/.env', 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2]]))
const env = { ...file, ...process.env }
const url = env.KV_REST_API_URL
const token = env.KV_REST_API_READ_ONLY_TOKEN || env.KV_REST_API_TOKEN
if (!url || !token) {
  console.error('Missing KV_REST_API_URL or KV_REST_API_READ_ONLY_TOKEN in fair-share-calc/.env')
  process.exit(1)
}

const count = Math.max(1, parseInt(process.argv[2], 10) || 30)
const days = Array.from({ length: count }, (_, i) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)).reverse()
const r = await fetch(`${url}/pipeline`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: JSON.stringify(days.map(d => ['HGETALL', 'ext:' + d])),
})
if (!r.ok) { console.error('Could not read the counts:', r.status); process.exit(1) }

const rows = (await r.json()).map(({ result = [] }, i) => {
  const o = { day: days[i] }
  for (let j = 0; j < (result || []).length; j += 2) o[result[j]] = Number(result[j + 1])
  return o
}).filter(o => o.reports)
if (!rows.length) { console.log(`No reports in the last ${count} days.`); process.exit(0) }

const pct = (a = 0, b = 0) => b ? Math.round(100 * a / b) + '%' : '-'
const show = (o) => ({
  'people': o.reports, 'pages checked': o.checked || 0,
  'greens': o.green || 0, 'green clicks': o.greenClicks || 0, 'clicked per green': pct(o.greenClicks, o.green),
  'oranges': o.orange || 0, 'orange clicks': o.orangeClicks || 0, 'clicked per orange': pct(o.orangeClicks, o.orange),
  'silent mode': pct(o.mode_silent, o.reports),
})
const total = {}
for (const o of rows) for (const [k, v] of Object.entries(o)) if (k !== 'day') total[k] = (total[k] || 0) + v
const { people, ...rest } = show(total)
console.table({ ...Object.fromEntries(rows.map(o => [o.day, show(o)])), 'all days': { people: `${people} (daily sum)`, ...rest } })
