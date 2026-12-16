#!/usr/bin/env node
// Send one Bluesky DM. Usage: node scripts/bsky-dm.mjs <handle> <textfile> [--send]
// Without --send it only checks. Refuses if a conversation already has messages.
// Credentials live outside the repo in fair-share-calc/.env
import fs from 'fs';
const [handle, file] = process.argv.slice(2), send = process.argv.includes('--send');
const env = Object.fromEntries(fs.readFileSync('/Applications/fair-share-calc/.env', 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));
const j = async r => { const b = await r.json(); if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(b)); return b; };
const s = await j(await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: env.BSKY_IDENTIFIER, password: env.BSKY_APP_PASSWORD }) }));
const pds = s.didDoc.service.find(x => x.id.endsWith('atproto_pds')).serviceEndpoint + '/xrpc/';
const H = { authorization: 'Bearer ' + s.accessJwt, 'content-type': 'application/json' };
const C = { ...H, 'atproto-proxy': 'did:web:api.bsky.chat#bsky_chat' };
const p = await j(await fetch(pds + 'app.bsky.actor.getProfile?actor=' + handle, { headers: H }));
console.log('to', p.displayName, '@' + p.handle, 'DMs:', p.associated?.chat?.allowIncoming);
const { convo } = await j(await fetch(pds + 'chat.bsky.convo.getConvoForMembers?members=' + p.did, { headers: C }));
const { messages } = await j(await fetch(pds + `chat.bsky.convo.getMessages?convoId=${convo.id}&limit=10`, { headers: C }));
if (messages.length) { console.log('ALREADY HAS MESSAGES, not sending:', messages.map(m => m.sentAt + ' ' + (m.text || '').slice(0, 80))); process.exit(1); }
const text = fs.readFileSync(file, 'utf8').trim();
const facets = []; const i = text.indexOf('workerowned.info');
if (i >= 0) { const b = Buffer.byteLength(text.slice(0, i)); facets.push({ index: { byteStart: b, byteEnd: b + 16 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://workerowned.info' }] }); }
console.log([...text].length, 'characters');
if (!send) { console.log('check only'); process.exit(0); }
const r = await j(await fetch(pds + 'chat.bsky.convo.sendMessage', { method: 'POST', headers: C, body: JSON.stringify({ convoId: convo.id, message: { text, facets } }) }));
console.log('SENT', r.id, r.sentAt);
const back = await j(await fetch(pds + `chat.bsky.convo.getMessages?convoId=${convo.id}&limit=3`, { headers: C }));
console.log('in thread:', back.messages.map(m => m.text));
