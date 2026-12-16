#!/usr/bin/env node
// Tell Bing, Yandex, Seznam and Naver (and through Bing: DuckDuckGo, Yahoo,
// Ecosia) that pages changed, with IndexNow. Google doesn't take IndexNow:
// it reads the sitemap (Search Console).
// Usage: node scripts/indexnow.mjs            every URL in the live sitemap
//        node scripts/indexnow.mjs <url> ...  just these
// The key is public by design: it lives at /<key>.txt on the site.
const KEY = '706fe8f619e09afbc5e3b906e7376d7f'
const HOST = 'www.workerowned.info'
let urls = process.argv.slice(2)
if (!urls.length) urls = (await (await fetch(`https://${HOST}/sitemap.txt`)).text()).split('\n').filter(Boolean)
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls }),
})
console.log(urls.length, 'URLs sent:', res.status, res.statusText, await res.text())
