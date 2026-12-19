// One-off: reply to a Bluesky post with anchor-text link facets.
// Usage: node scripts/bsky-anchor-reply.mjs <drafts.json> <n> [--send]  (n = draft number; dry run without --send)
// spec: { parentUri, segments: [ "plain text" | {text, uri} ] }
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('/Applications/fair-share-calc/.env','utf8').split('\n')
  .map(l=>l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m=>[m[1],m[2].replace(/^['"]|['"]$/g,'')]));
const API='https://bsky.social/xrpc';
const all=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const spec=Array.isArray(all)?all.find(d=>String(d.n)===process.argv[3]):all;if(!spec)throw new Error('no draft '+process.argv[3]);if(spec.sent)throw new Error('already sent: '+spec.sent);
const send=process.argv.includes('--send');
let text='';const facets=[];const b=s=>Buffer.byteLength(s,'utf8');
for(const seg of spec.segments){
  if(typeof seg==='string'){text+=seg;continue;}
  const s=b(text);text+=seg.text;
  facets.push({index:{byteStart:s,byteEnd:s+b(seg.text)},features:[{$type:'app.bsky.richtext.facet#link',uri:seg.uri}]});
}
console.log(`${[...text].length} chars\n${text}\n`);
for(const f of facets){const t=Buffer.from(text).subarray(f.index.byteStart,f.index.byteEnd).toString();console.log(`  [${t}] -> ${f.features[0].uri}`);}
if([...text].length>300) throw new Error('over 300 chars');
if(!send){console.log('\n(dry run)');process.exit(0);}
const auth=await (await fetch(API+'/com.atproto.server.createSession',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:env.BSKY_IDENTIFIER,password:env.BSKY_APP_PASSWORD})})).json();
if(!auth.accessJwt) throw new Error('login failed');
const H={Authorization:`Bearer ${auth.accessJwt}`};
const p=(await (await fetch(`${API}/app.bsky.feed.getPosts?uris=${encodeURIComponent(spec.parentUri)}`,{headers:H})).json()).posts[0];
const root=p.record.reply?.root??{uri:p.uri,cid:p.cid};
const record={$type:'app.bsky.feed.post',text,facets,langs:['en'],createdAt:new Date().toISOString(),reply:{root,parent:{uri:p.uri,cid:p.cid}}};
const r=await fetch(API+'/com.atproto.repo.createRecord',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify({repo:auth.did,collection:'app.bsky.feed.post',record})});
if(!r.ok) throw new Error(`post failed ${r.status} ${await r.text()}`);
const d=await r.json();console.log('Posted: https://bsky.app/profile/'+auth.handle+'/post/'+d.uri.split('/').pop());
if(Array.isArray(all)){spec.sent=new Date().toISOString();fs.writeFileSync(process.argv[2],JSON.stringify(all,null,1)+'\n');}
