// Receives the test log from an unpacked copy of the extension and writes it
// to extension-test-log.json, so testing on any site (Amazon included) is
// just browsing. Listens on 127.0.0.1 only.
//   node scripts/extension-log-server.mjs [out.json]
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'

const OUT = process.argv[2] || 'extension-test-log.json'
createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/log') { res.writeHead(404).end(); return }
  let body = ''
  req.on('data', c => { body += c; if (body.length > 5e6) req.destroy() })
  req.on('end', () => {
    try {
      const log = JSON.parse(body)
      writeFileSync(OUT, JSON.stringify(log, null, 2))
      const last = log[log.length - 1]
      console.log(`${log.length} entries; latest: [${last?.outcome}] ${last?.title?.slice(0, 70) ?? ''}`)
      res.writeHead(204).end()
    } catch { res.writeHead(400).end() }
  })
}).listen(4789, '127.0.0.1', () => console.log(`writing extension log to ${OUT}`))
