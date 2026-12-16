#!/usr/bin/env node
// Top-level Bluesky posts from a drafts file, one at a time.
// Usage: node scripts/bsky-post.mjs [draftsFile] [n] [--send]
//   no n: list drafts with length and status
//   n:    check draft n (resolves every @mention, counts characters)
//   n --send: post it and record the post URL in the drafts file
// @handle mentions become real mentions (they notify the account), links become clickable.
// Will sends these by hand when he feels like it, not on a timer.
// A draft's `image` (from scripts/picks-screenshot.mjs) is attached; `items` lists the picks it shows.
// Credentials live outside the repo in fair-share-calc/.env
import fs from 'fs';

const args = process.argv.slice(2);
const send = args.includes('--send');
const rest = args.filter(a => a !== '--send');
const file = rest.find(a => a.endsWith('.json')) || 'promo/bsky-picks-posts.json';
const n = rest.find(a => /^\d+$/.test(a));
const drafts = JSON.parse(fs.readFileSync(file, 'utf8'));
const API = 'https://bsky.social/xrpc';
const graphemes = t => [...new Intl.Segmenter().segment(t)].length;

if (n === undefined) {
  drafts.forEach((d, i) => console.log(`${i + 1}. [${d.posted ? 'POSTED ' + d.posted : d.dropped ? 'DROPPED' : 'draft'}] ${graphemes(d.text)} chars\n   ${d.text}\n`));
  process.exit(0);
}
const d = drafts[n - 1];
if (!d) throw new Error(`No draft ${n}`);
if (d.posted && send) throw new Error(`Draft ${n} already posted: ${d.posted}`);
if (d.dropped && send) throw new Error(`Draft ${n} was dropped: ${d.dropped}`);

const bytes = s => Buffer.byteLength(s, 'utf8');
const facets = [];
for (const m of d.text.matchAll(/https?:\/\/[^\s,;!?)]+[^\s,;!?).]|(?:www\.)?workerowned\.info[^\s,;!?)]*[^\s,;!?).]?/g)) {
  const uri = m[0].startsWith('http') ? m[0] : `https://${m[0]}`;
  const s = bytes(d.text.slice(0, m.index));
  facets.push({ index: { byteStart: s, byteEnd: s + bytes(m[0]) }, features: [{ $type: 'app.bsky.richtext.facet#link', uri }] });
}
for (const m of d.text.matchAll(/(?<![\w@.])@((?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*)/gi)) {
  const r = await fetch(`${API}/com.atproto.identity.resolveHandle?handle=${m[1]}`);
  if (!r.ok) throw new Error(`Can't resolve @${m[1]}: ${r.status}`);
  const { did } = await r.json();
  const s = bytes(d.text.slice(0, m.index));
  facets.push({ index: { byteStart: s, byteEnd: s + bytes(m[0]) }, features: [{ $type: 'app.bsky.richtext.facet#mention', did }] });
}
for (const m of d.text.matchAll(/(?<![\w#])#([a-z][\w]*)/gi)) {
  const s = bytes(d.text.slice(0, m.index));
  facets.push({ index: { byteStart: s, byteEnd: s + bytes(m[0]) }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: m[1] }] });
}
const len = graphemes(d.text);
console.log(d.text);
console.log(`\n${len} chars, ${facets.length} facets:`, facets.map(f => f.features[0].uri || f.features[0].did || '#' + f.features[0].tag).join(' '));
if (len > 300) throw new Error('Over 300 characters');
if (d.image) { if (!fs.existsSync(d.image)) throw new Error('Missing image ' + d.image); console.log('image:', d.image, Math.round(fs.statSync(d.image).size / 1024) + ' KB'); }
if (!send) { console.log('check only'); process.exit(0); }

const env = Object.fromEntries(fs.readFileSync('/Applications/fair-share-calc/.env', 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));
const j = async r => { const b = await r.json(); if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(b)); return b; };
const s = await j(await fetch(`${API}/com.atproto.server.createSession`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: env.BSKY_IDENTIFIER, password: env.BSKY_APP_PASSWORD }) }));
const rec = { $type: 'app.bsky.feed.post', text: d.text, facets, createdAt: new Date().toISOString(), langs: ['en'] };
if (d.image) {
  // Screenshot from scripts/picks-screenshot.mjs; JPEG size comes from its SOF marker
  const buf = fs.readFileSync(d.image);
  let o = 2; while (o < buf.length && !(buf[o + 1] >= 0xc0 && buf[o + 1] <= 0xc2)) o += 2 + buf.readUInt16BE(o + 2);
  const aspectRatio = { height: buf.readUInt16BE(o + 5), width: buf.readUInt16BE(o + 7) };
  const { blob } = await j(await fetch(`${API}/com.atproto.repo.uploadBlob`, { method: 'POST', headers: { authorization: 'Bearer ' + s.accessJwt, 'content-type': 'image/jpeg' }, body: buf }));
  rec.embed = { $type: 'app.bsky.embed.images', images: [{ alt: d.alt || '', image: blob, aspectRatio }] };
}
const out = await j(await fetch(`${API}/com.atproto.repo.createRecord`, { method: 'POST', headers: { authorization: 'Bearer ' + s.accessJwt, 'content-type': 'application/json' }, body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record: rec }) }));
d.posted = `${new Date().toISOString().slice(0, 16)}Z https://bsky.app/profile/${s.handle}/post/${out.uri.split('/').pop()}`;
fs.writeFileSync(file, JSON.stringify(drafts, null, 2) + '\n');
console.log('POSTED', d.posted);
