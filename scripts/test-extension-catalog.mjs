// Real listings from both sites, asked for by name: nearly all should come back
// green, as the same item. Prints the ones that don't. About 20 seconds.
//
//   node scripts/test-extension-catalog.mjs

import './lib/local-search.mjs';import {readFileSync} from 'fs';import * as N from '../extension/lib/match.js';
const m=JSON.parse(readFileSync(new URL('../public/data/category-map.json', import.meta.url)));let live=0,err=0;const w=[];const gate=async f=>{while(live>=14)await new Promise(r=>w.push(r));live++;try{return await f()}finally{live--;w.shift()?.()}};
const api=s=>q=>gate(async()=>{for(let i=0;i<3;i++)try{const r=await fetch(`${s.site}/api/search?limit=20&q=${encodeURIComponent(q)}`,{signal:AbortSignal.timeout(12000)});if(r.ok)return N.withoutBlocked((await r.json()).results||[],m.blockStores)}catch{}err++;return[]});
const Q='jacket boots backpack skillet tent lamp puzzle cream vitamin knife pants headphones guitar toy dress wallet pillow flour brush gloves bike water oil sunglasses towel necklace detergent hoodie leash cheese scarf cutting+board sunscreen spatula microphone cooler vase granola leggings helmet razor basket'.split(' ').map(x=>x.replace('+',' '));
for(const id of['worker','purpose']){const S=N.SOURCES[id],a=api(S);const P=(await Promise.all(Q.map(async q=>{const r=(await a(q)).filter(r=>r.available!==false);return[r[3],r[11],r[17]].filter(Boolean)}))).flat();
const n={};const bad=[];let i=0;await Promise.all(Array.from({length:10},async()=>{while(i<P.length){const p=P[i++];const t=p.title.replace(/@.*/,'');const r=await N.findMatches({site:'amazon.com',title:t+', Black',brand:'',categories:[]},m.swapTypes,a,S);const k=r.strong?(r.kind==='item'?'GREEN':'orange'):r.matches.length?'popup':'quiet';n[k]=(n[k]||0)+1;const hit=r.matches.some(x=>x.url===p.url||x.title===p.title);if(k!=='GREEN'||!hit)bad.push(`${k}${hit?'':' (not listed)'} ${p.title.slice(0,70)} [${p.store_name.slice(0,16)}] -> ${r.matches[0]?.title.slice(0,55)||''}`)}}));console.log('==',id,P.length,JSON.stringify(n),'\n'+bad.sort().join('\n'))}console.log('failed',err);
