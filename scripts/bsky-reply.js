#!/usr/bin/env node
// Posts replies to specific Bluesky posts with clickable link facets.
// Usage: node scripts/bsky-reply.js
//
// Each reply object needs: url, text
// URLs in the text are auto-detected and made clickable.

import fs from 'fs';

// Credentials live outside the repo in fair-share-calc/.env (BSKY_IDENTIFIER, BSKY_APP_PASSWORD)
const ENV_PATH = '/Applications/fair-share-calc/.env';
const env = Object.fromEntries(
  fs.readFileSync(ENV_PATH, 'utf8').split('\n')
    .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map(m => [m[1], m[2].replace(/^['"]|['"]$/g, '')])
);
const BSKY_HANDLE = env.BSKY_IDENTIFIER || 'iesai.bsky.social';
const BSKY_APP_PASSWORD = env.BSKY_APP_PASSWORD;
if (!BSKY_APP_PASSWORD) throw new Error(`BSKY_APP_PASSWORD missing from ${ENV_PATH}`);
const API = 'https://bsky.social/xrpc';

const REPLIES = [
  {
    url: 'https://bsky.app/profile/stranraer.bsky.social/post/3n5yng3pwys2k',
    text: "i'd say the gift card doesn't count, amazon already has that money. for the stuff you can't find elsewhere, try workerowned.info. it's an amazon-like search of things sold or made by worker-owned shops",
  },
  {
    url: 'https://bsky.app/profile/kathyswords.bsky.social/post/3n5yge6hmck2y',
    text: "thank you! that would help a lot. if you can't find something or know a place we're missing, let us know",
  },
  {
    url: 'https://bsky.app/profile/tywebb-bcc.bsky.social/post/3n5yeg3ju3s2o',
    text: "nice, WinCo's already in there. thanks for checking!",
  },
  {
    url: 'https://bsky.app/profile/aspwriter85.bsky.social/post/3n5yeoca34k23',
    text: "Scheels has a lot of toddler and kids' clothes online, and it's employee-owned. sale shirts start under $20",
  },
  {
    url: 'https://bsky.app/profile/betsy-cazden.bsky.social/post/3n5xrypbhvc2p',
    text: "for anyone who wants to try it, workerowned.info is an amazon-like search of stuff sold or made by worker-owned shops. links go straight to the shops, no login or fees",
  },
  {
    url: 'https://bsky.app/profile/wallflowerwildco.bsky.social/post/3n5xsuvn3gc26',
    text: "Artisans Cooperative might be worth a look too. it's a handmade marketplace owned by the makers",
  },
  {
    url: 'https://bsky.app/profile/k-d-keenan.bsky.social/post/3n5vlnpdeuc2o',
    text: "if anyone's stuck on where to shop instead, workerowned.info is an amazon-like search of stuff sold or made by worker-owned shops",
  },
  {
    url: 'https://bsky.app/profile/tywebb-bcc.bsky.social/post/3n5wjtotxfc2u',
    text: "ha. which store is it? we keep a directory of worker-owned places and want to make sure it's in there",
  },
  {
    url: 'https://bsky.app/profile/autonomynews.co/post/3n5vpzsndyk2l',
    text: "Almost there, let's go! Worker-owned news is worth paying for.",
  },
  {
    url: 'https://bsky.app/profile/savoy234ever.bsky.social/post/3n5uewzpb7s2v',
    text: "and for stuff you can't find locally, workerowned.info only shows things sold or made by worker-owned companies",
  },
  {
    url: 'https://bsky.app/profile/sirkidd2003.bsky.social/post/3n5ttowaets26',
    text: "co-ops + unions is a great combo. the more people buy from the worker-owned places that already exist, the more of them we get",
  },
  {
    url: 'https://bsky.app/profile/vegascookies.bsky.social/post/3n5v2z7gnfc25',
    text: "bingo is a fun way to do it. for the Amazon boxes, workerowned.info might help: it's an amazon-like search, but it only shows stuff sold or made by worker-owned companies. links go straight to the shops, no login or fees",
  },
  {
    url: 'https://bsky.app/profile/rileytchiweenie2.bsky.social/post/3n5szslqhjk2b',
    text: "for anyone who needs somewhere else to shop in the meantime, workerowned.info is an amazon-like search, but only for stuff sold or made by worker-owned companies",
  },
  {
    url: 'https://bsky.app/profile/kbb2025.bsky.social/post/3n5qraqac622u',
    text: "for next time, Thrifty White is an employee-owned pharmacy that sells test strips online. they have OneTouch, FreeStyle and Accu-Chek",
  },
  {
    url: 'https://bsky.app/profile/sarkat.bsky.social/post/3n5r3qajtvc26',
    text: "workerowned.info might help with the Amazon part. it's an amazon-like search, but it only shows stuff sold or made by worker-owned businesses, so that bit of research is already done. links go straight to the shops, no login or fees",
  },
  {
    url: 'https://bsky.app/profile/omivel.bsky.social/post/3n5p7uciz3s2p',
    text: "what's the business? we keep a directory of worker-owned ones and we're always looking for more to add",
  },
  {
    url: 'https://bsky.app/profile/danaw.djparticle.com/post/3n5ndk2mkqc2f',
    text: "for Blu-rays, Zia Records and Bull Moose both ship and they're employee-owned. lots of used ones too, so it can come out pretty cheap",
  },
  {
    url: 'https://bsky.app/profile/thatdale.bsky.social/post/3n5nrl6wnpk2k',
    text: "LocalRiver is a great name. we made something close: workerowned.info is an amazon-like search, but it only shows stuff sold or made by worker-owned businesses. it's not by location, but the links go straight to the shops, no login or fees",
  },
  {
    url: 'https://bsky.app/profile/andyzahn.bsky.social/post/3n5kktdr2kc2x',
    text: "a whole family doing it together is great. worker-owned shops are a good one to add for next year too, since the money goes to the people doing the work",
  },
  {
    url: 'https://bsky.app/profile/verasev.northsky.social/post/3n5gf4rczrs25',
    text: "Microcosm Publishing in Portland is worker-owned and has Monsieur leather journals, sewn so they lay flat, with a ribbon. there's a navy ruled one for $13.95: https://microcosmpublishing.com/catalog/journals/7607",
  },
  {
    url: 'https://bsky.app/profile/sols1176.bsky.social/post/3n5dwipehqk2k',
    text: "that's exactly why i made the site @cooperatives.bsky.social linked! if you know an employee-owned business that's missing, tell me and i'll look into adding it",
  },
  {
    url: 'https://bsky.app/profile/julietacamp.bsky.social/post/3n56i3iyyyk2r',
    text: "good timing! workerowned.info is an amazon-like search, but it only shows stuff sold or made by worker-owned companies. links go straight to their sites, no login, no fees",
  },
  {
    url: 'https://bsky.app/profile/chelseadoll.bsky.social/post/3n55fwy2xzc2f',
    text: "there is! Artisans Cooperative is an Etsy alternative owned by the makers, handmade only. you can search their stuff along with other worker-owned shops on workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/pgzulian.bsky.social/post/3n4zoidxkbk24',
    text: "Mondragon is such a good model. there are worker co-ops and employee-owned companies here in the US you can already buy from, and buying from them is how they grow",
  },
  {
    url: 'https://bsky.app/profile/x002657x.bsky.social/post/3n4xlwuqd6s2i',
    text: "there's workerowned.info! it's an amazon-like search but it only shows stuff sold or made by worker-owned companies. the links go straight to their sites, no login or fees",
  },
  {
    url: 'https://bsky.app/profile/brucewilson.bsky.social/post/3n4qnmyakas2x',
    text: "same here. for the stuff that's harder to find, we made a search of stores owned by their employees, so it's easier to skip them: workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/vivaldi.com/post/3n4bg2vkttc26',
    text: "an employee-owned browser, let's go! you're now listed at workerowned.info/store/vivaldi, a free searchable marketplace of worker and employee owned companies",
  },
  {
    url: 'https://bsky.app/profile/sallyballroom.bsky.social/post/3n45wunq5ps2a',
    text: "costco's a solid pick! for the stuff you'd normally get online, worker-owned shops ship too. workerowned.info searches them all in one place",
  },
  {
    url: 'https://bsky.app/profile/westerns.bsky.social/post/3n45sji3nfk2y',
    text: "100%. workerowned.info makes buying direct easier: it searches products from worker-owned shops and co-ops, and every link goes straight to their own site",
  },
  {
    url: 'https://bsky.app/profile/c-s-smith.bsky.social/post/3n46iulpubc22',
    text: "Bull Moose might be your spot! it's an employee-owned music and movie store in maine and NH with tons of used DVDs and CDs, and they ship. you can search their catalog at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/napaaqtuk.bsky.social/post/3n3ysjwewzs2n',
    text: "Artisans Cooperative is another good one, it's owned by the makers themselves and bans resellers and AI art. you can search them alongside other worker-owned shops at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/dominicnoble.bsky.social/post/3n3vdd5bg722z',
    text: "Artisans Cooperative is a good one, it's owned by the makers and bans resellers and AI art. you can search them and other worker-owned shops at workerowned.info, links go straight to their shops",
  },
  {
    url: 'https://bsky.app/profile/kdc.bsky.social/post/3n3qgwq5cl22q',
    text: "try workerowned.info! it's an amazon-like search but only for stuff made or sold by worker-owned businesses and artisan co-ops. no login, no fees, links go straight to their shops",
  },
  {
    url: 'https://bsky.app/profile/scalzi.com/post/3n3reta2mgk2y',
    text: "and if you make it at home, Equal Exchange, Dean's Beans and Gimme! Coffee are all worker-owned and ship beans",
  },
  {
    url: 'https://bsky.app/profile/juliabricklin.com/post/3n3p4etf66s2n',
    text: "1,195 days, let's go! what was the hardest thing to find somewhere else?",
  },
  {
    url: 'https://bsky.app/profile/margaret.bsky.social/post/3n3p6fsxohs26',
    text: "not mine, but @justseeds.bsky.social! worker-owned co-op of political printmakers",
  },
  {
    url: 'https://bsky.app/profile/lydiabeeyoobee.bsky.social/post/3n3nr44bzqc2a',
    text: "try Artisans Cooperative! it's owned by its makers, and their handmade policy rules out resellers and art that leans on AI. Handwork in Ithaca is an artisan co-op that sells online too. you can search both at workerowned.info, links go straight to their shops",
  },
  {
    url: 'https://bsky.app/profile/4wildplaces.bsky.social/post/3n3cxtjnkks2y',
    text: "if it helps with the hunt, plenty of worker-owned companies sell direct online, like King Arthur Baking, Equal Exchange, Bob's Red Mill, Raven Book Store. buying from them helps them grow",
  },
  {
    url: 'https://bsky.app/profile/momlaw83.bsky.social/post/3n3ctu3xb222p',
    text: "for the find-an-alternative part, workerowned.info is an amazon-like search that only shows stuff from worker-owned companies, and the links go straight to their own shops",
  },
  {
    url: 'https://bsky.app/profile/dadonadyingplanet.bsky.social/post/3n3d5lijeuc2e',
    text: "good on your bookseller. for anyone without a local shop, Raven Book Store in Lawrence is worker-owned and ships",
  },
  {
    url: 'https://bsky.app/profile/hearthfox.bsky.social/post/3n2ykgb2lqk2r',
    text: "for the commission route, Artisans Cooperative is owned by its makers and grew out of the Etsy seller strike. Justseeds is a worker co-op of printmakers too, great for posters",
  },
  {
    url: 'https://bsky.app/profile/nicolashenin.net/post/3n34tgrpres25',
    text: "bonus points if the bookstore is worker-owned. Raven Book Store in Lawrence (literally wrote How to Resist Amazon and Why), Red Emma's, and Bluestockings all ship, and Libro.fm for audiobooks",
  },
  {
    url: 'https://bsky.app/profile/dnoven.bsky.social/post/3n33okfjexc2m',
    text: "buying direct is the move. a lot of brands you can buy direct are worker-owned too, like Dansko, Taylor Guitars, Equal Exchange",
  },
  {
    url: 'https://bsky.app/profile/stephielynn204.bsky.social/post/3n35f5ilyjc2f',
    text: "it's not everything yet, but workerowned.info is an amazon-like search for stuff sold by worker-owned companies. no login, no fees, links go straight to the shops",
  },
  {
    url: 'https://bsky.app/profile/bluebird07843.bsky.social/post/3n36bswgz5222',
    text: "closest thing right now might be workerowned.info. it's an amazon-like search but it only shows stuff from worker-owned companies that ship, and the links go straight to their own sites",
  },
  {
    url: 'https://bsky.app/profile/cooperatives.bsky.social/post/3n363hnvyj22z',
    text: "making it easier to start a worker co-op is the kind of unglamorous policy that adds up. let's go Pennsylvania",
  },
  {
    url: 'https://bsky.app/profile/ritaswartz.bsky.social/post/3n3atuoadgs2u',
    text: "buying from them helps them grow too. workerowned.info is an amazon-like search that only shows stuff from worker-owned and employee-owned companies, and the links go straight to their shops",
  },
  {
    url: 'https://bsky.app/profile/sophiaflorence.bsky.social/post/3n3b4qtc2kc2m',
    text: "they're out there already, King Arthur Baking, Bob's Red Mill, Equal Exchange, plenty of bookstores and bike shops. buying from them is how they grow",
  },
  {
    url: 'https://bsky.app/profile/anoncracy.bsky.social/post/3n33zgygfxc2x',
    text: "Great find, thank you! AVID is now in the directory: workerowned.info/store/avid-products. Since they sell through resellers, we're linking their where-to-buy page for now and will add their headsets from CDW next. More tips like this, let's go",
  },
  {
    url: 'https://bsky.app/profile/caffeine-queen.bsky.social/post/3n2zuxqv7pc2u',
    text: "it's a lot easier if you chip away one purchase at a time. workerowned.info is a searchable marketplace of worker-owned shops for the everyday stuff, so you can swap out some Amazon orders without overhauling everything",
  },
  {
    url: 'https://bsky.app/profile/margaret.bsky.social/post/3mxhrq7ithc2q',
    text: "Baltimore has so many worker co-ops for one city. Red Emma's, Taharka Brothers, Baltimore Bicycle Works. Great to see the investment side that made it possible get written up.",
  },
  {
    url: 'https://bsky.app/profile/heatherrandell.bsky.social/post/3mxw5ph2l6s23',
    text: "for anyone else canceling Prime and wondering where to shop instead, we built workerowned.info, a searchable marketplace of worker-owned online stores. coffee, clothes, books, toothpaste, all from co-ops",
  },
  {
    url: 'https://bsky.app/profile/miaganga.bsky.social/post/3my3e4cpwbk26',
    text: "for anyone cancelling Amazon and looking for alternatives we built an online marketplace of worker-owned shops, workerowned.info. not just niche stuff, essentials, sweatshirts, candy! shoes, books, candy!",
  },
  {
    url: 'https://bsky.app/profile/sandrako.bsky.social/post/3mzlb3qwfi22e',
    text: "some of those ethical alternatives already exist. for the Amazon part, we built workerowned.info, a searchable marketplace of worker-owned shops",
  },
  {
    url: 'https://bsky.app/profile/thecurmudgeon.bsky.social/post/3mzoe6t2m7s2q',
    text: "that second part is why we built workerowned.info, a searchable marketplace of worker-owned businesses. should make it easier to actually keep the money in co-ops",
  },
  {
    url: 'https://bsky.app/profile/cooperatives.bsky.social/post/3mzlsxedpn22o',
    text: "more than 60 is a lot more than I would've guessed. hoping Fertile Ground gets its doors open soon",
  },
  {
    url: 'https://bsky.app/profile/hellgatenyc.com/post/3mznn2cw5tg2o',
    text: "a shared back office for worker-owned newsrooms makes so much sense. every hour off ops is an hour of reporting. let's go",
  },
  {
    url: 'https://bsky.app/profile/hiddenhorses.bsky.social/post/3n22cfat5jk2n',
    text: "nice! added you guys to our directory and looking forward to see what comes out",
  },
  {
    url: 'https://bsky.app/profile/todmaffin.com/post/3mzyl7ugxdy2b',
    text: "we're US-based but we've got some Canadian worker co-ops on workerowned.info, like Just Us! Coffee in Nova Scotia and Urbane Cyclist in Toronto",
  },
  {
    url: 'https://bsky.app/profile/dylanroth.bsky.social/post/3n227wm33a227',
    text: "Pop Heist is a good one. Darker Times is worker-owned too if you're into horror. we keep a list of worker-owned media at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/cooperativesuk.bsky.social/post/3n27fjyo7hc2e',
    text: "equal pay and still going 30 years later. let's go Unicorn",
  },
  {
    url: 'https://bsky.app/profile/currentaffairs.bsky.social/post/3n256ocbyts2f',
    text: "if you're skipping Starbucks, there are a lot of worker co-op roasters that ship. Just Coffee, Equal Exchange, Slow Bloom, Thread. all on workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/democracyop.bsky.social/post/3n2d2qtj3tc2z',
    text: "Artisans Cooperative is worth a look. it's owned by its makers and grew out of the Etsy seller strike. we list them with other worker-owned shops at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/loreleikelly.bsky.social/post/3n2di533vhk2v',
    text: "employee-owned businesses and user-owned AI in the same research agenda. let's go",
  },
  {
    url: 'https://bsky.app/profile/run-dzeiher-run.bsky.social/post/3n27ekjptak2q',
    text: "for anyone else canceling Prime, we built workerowned.info, a searchable marketplace of products from worker-owned co-ops and employee-owned companies",
  },
  {
    url: 'https://bsky.app/profile/klemens.bsky.social/post/3n27hxp3ke52u',
    text: "if your assistant needs somewhere to look, workerowned.info is a searchable marketplace of worker-owned and employee-owned stores. every result links straight to the shop",
  },
  {
    url: 'https://bsky.app/profile/uppaalaska.bsky.social/post/3n2bsetpsss2a',
    text: "for the Bezos part of the list, workerowned.info is a searchable marketplace of worker-owned shops if anyone needs somewhere to go instead",
  },
  {
    url: 'https://bsky.app/profile/theogleveller.bsky.social/post/3n2ow2i6vf22s',
    text: "and for the stuff you can't find locally, workerowned.info is a searchable marketplace of worker-owned shops that ship",
  },
  {
    url: 'https://bsky.app/profile/colleenky.bsky.social/post/3n2jo273ses2a',
    text: "worker co-ops too. getting a vote in how your workplace is run is about as mini-democracy as it gets",
  },
  {
    url: 'https://bsky.app/profile/brianloveswords.com/post/3n2mrcxgkbc2g',
    text: "they've been 100% employee-owned since 2004 too. the logo and the flour both rule",
  },
  {
    url: 'https://bsky.app/profile/plourd.bsky.social/post/3n2qzzix56225',
    text: "that's kind of the idea behind workerowned.info, an amazon-like site but it only shows stuff sold or made by worker-owned companies. buying from them is how they get big enough to compete",
  },
  {
    url: 'https://bsky.app/profile/rahawahaile.bsky.social/post/3n2m43zn5es2n',
    text: "added Scratch to workerowned.info with the other worker-owned media. hope you hit 1,000!",
  },
  {
    url: 'https://bsky.app/profile/silverspookguy.bsky.social/post/3n2osc2yrg223',
    text: "added Silver Spook Games to workerowned.info. fighting to overturn capitalism in a game made by a worker-owned studio is a great combo",
  },
  {
    url: 'https://bsky.app/profile/misselainious.bsky.social/post/3n2vl5nyh322q',
    text: "no app yet, but the site works on your phone. no login needed, just search and the links go straight to the company's own site",
  },
  {
    url: 'https://bsky.app/profile/wordsfailme123.bsky.social/post/3n2pvixvnoc2c',
    text: "if there's nothing local, workerowned.info might help. it's an amazon-like site but it only shows stuff from worker-owned companies that ship. buying from them is how they grow",
  },
  {
    url: 'https://bsky.app/profile/troubledminnesotan.bsky.social/post/3n2tl4h7dxs2u',
    text: "Artisans Cooperative is a good place to land. it's an Etsy alternative owned by the makers who sell on it, so no shareholders deciding to sell your work to AI",
  },
  {
    url: 'https://bsky.app/profile/iamunknownuser.bsky.social/post/3n2u6yz4g4224',
    text: "it's easier than people think too. try workerowned.info! it's an amazon-like search but it only shows stuff sold or made by worker-owned companies, and the links go straight to their own sites",
  },
  {
    url: 'https://bsky.app/profile/ravenswordpress.com/post/3n2w5yilyz22c',
    text: "for anyone shopping this thread instead of Black Friday: workerowned.info is a searchable marketplace of stuff made or sold by worker-owned businesses. no login, no fees, links go straight to the shops",
  },
  {
    url: 'https://bsky.app/profile/bleafinchange.bsky.social/post/3n2yyt56sns2r',
    text: "for the stuff you can't get at Costco or local, workerowned.info is a searchable marketplace of worker-owned shops. coffee, clothes, books, toothpaste, games, all linking straight to the shops",
  },
  {
    url: 'https://bsky.app/profile/helioscrivener.bsky.social/post/3n2yxghdxf22f',
    text: "for the stuff you have to order online, we built workerowned.info, a searchable marketplace of things sold by worker-owned businesses. buying from them helps them grow",
  },
  {
    url: 'https://bsky.app/profile/kmargeson.bsky.social/post/3n3dw7ktbos2c',
    text: "for the ability-to-shop-alternatives part, workerowned.info is a searchable marketplace of stuff sold by worker-owned businesses. not every category yet, but more than you'd think",
  },
  {
    url: 'https://bsky.app/profile/pfchappyind.bsky.social/post/3n3dv2tsh4s2l',
    text: "for spring, Gardener's Supply is employee-owned and Sow True Seed and Applewood Seed ship seeds too. no Home Depot needed",
  },
  {
    url: 'https://bsky.app/profile/tx-sam.bsky.social/post/3n3cxctd7422r',
    text: "same plan here. for the stuff we can't find locally we've been going to worker-owned shops, there are a lot more of them online than I expected",
  },  {
    url: 'https://bsky.app/profile/dhlovelife.bsky.social/post/3n2uxyw5nc22u',
    text: "thank you so much for sharing this! it sent us a ton of new visitors. means a lot",
  },
  {
    url: 'https://bsky.app/profile/turbokat42.bsky.social/post/3n4dgd7pnik2m',
    text: "and they're listed at workerowned.info/store/king-arthur-baking-company alongside a bunch of other worker and employee owned shops, if you want more like them",
  },
  {
    url: 'https://bsky.app/profile/emmagoldman.bsky.social/post/3n4epfdid6225',
    text: "something good in the flour! if you want more like these two, workerowned.info is a searchable marketplace of worker and employee owned shops",
  },
  {
    url: 'https://bsky.app/profile/jenmercieca.bsky.social/post/3n4i3k5mp4c2a',
    text: "if you want more places like King Arthur, try workerowned.info! it's a searchable marketplace like Amazon, but it only shows stuff sold or made by worker-owned businesses. King Arthur's on there too",
  },
  {
    url: 'https://bsky.app/profile/chimeracoder.bsky.social/post/3n4jgoxqpv22w',
    text: "workerowned.info might help! stuff from worker-owned shops only, no Amazon. books, records, clothes, tons of stuff, plus a holiday gift guide",
  },
  {
    url: 'https://bsky.app/profile/bluebutterflymom.bsky.social/post/3n4e6a2mbic2i',
    text: "workerowned.info/holiday-gifts might help! it's a gift guide with stuff from worker-owned shops only, no Amazon. books, records, chocolate, games and so on",
  },
  {
    url: 'https://bsky.app/profile/areteagape.bsky.social/post/3n4la5p5vis2l',
    text: "workerowned.info might help! stuff from worker-owned shops only, no Amazon. books, music, clothes, kitchen stuff, plus a holiday gift guide",
  },
  {
    url: 'https://bsky.app/profile/jenbunnee.bsky.social/post/3n4nfkz72f22p',
    text: "if you want indie bookstores that are also worker-owned, Pilsen Community Books and Bull Moose both sell online. more at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/tigard-stripes.bsky.social/post/3n4ku7nsbzc2m',
    text: "agreed! for anything you can't find locally, workerowned.info is a searchable marketplace of worker-owned shops, including Oregon ones like Microcosm Publishing, Soft Star Shoes and Bi-Mart",
  },
  {
    url: 'https://bsky.app/profile/raxkingisdead.bsky.social/post/3n4l24gnpvs2j',
    text: "Handwork in Ithaca might be your spot! it's a worker co-op of local potters and makers, handmade mugs around $35 to $70 and they ship. workerowned.info/store/handwork-ithaca-s-artisan-cooperative",
  },
  {
    url: 'https://bsky.app/profile/tylerglaiel.com/post/3n4lbz5hnhk26',
    text: "Artisans Cooperative is a good one! it's owned by the makers, handmade only, and bans resellers and AI art. you can search it alongside other worker-owned shops at workerowned.info",
  },
  {
    url: 'https://bsky.app/profile/whyisthat.bsky.social/post/3n3kspghlrs2m',
    text: "someone did! workerowned.info is a free searchable marketplace like Amazon, but it only shows stuff sold or made by worker-owned businesses. no login, no fees, links go straight to the shops",
  },
  {
    url: 'https://bsky.app/profile/psychopete.bsky.social/post/3n3dshg3e7c2j',
    text: "for the Amazon entry, maybe add workerowned.info as a place to shop instead? it's a free searchable marketplace like Amazon, but only worker-owned and employee-owned businesses. no login, no fees, links go straight to the shops",
  },
];
const SENT_LOG = 'scripts/.bsky-sent.json';

// CLI args
// --all         Send all unsent, spaced by --gap minutes (default 90)
// --gap 120     Minutes between replies (default 90)
// --next        Send only the next unsent reply, then exit
// --dry         Preview what would be sent without posting
// (no args)     Same as --next
const cliArgs = process.argv.slice(2);
const DRY_RUN = cliArgs.includes('--dry');
const SEND_ALL = cliArgs.includes('--all');
function getArg(name, fallback) {
  const idx = cliArgs.indexOf('--' + name);
  return idx >= 0 && cliArgs[idx + 1] ? Number(cliArgs[idx + 1]) : fallback;
}
const GAP_MINUTES = getArg('gap', 90);
// --gaps 21,7,64,11  per-reply waits in minutes (overrides --gap; last value repeats)
const gapsIdx = cliArgs.indexOf('--gaps');
const GAPS = gapsIdx >= 0 ? String(cliArgs[gapsIdx + 1] || '').split(',').filter(Boolean).map(Number) : [];
const gapFor = i => (GAPS.length ? GAPS[Math.min(i, GAPS.length - 1)] : GAP_MINUTES);

function loadSent() {
  try { return JSON.parse(fs.readFileSync(SENT_LOG, 'utf8')); } catch { return []; }
}
function saveSent(sent) {
  fs.writeFileSync(SENT_LOG, JSON.stringify(sent, null, 2) + '\n');
}

let authToken = null;
let authorDid = null;

async function authenticate() {
  const res = await fetch(API + '/com.atproto.server.createSession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: BSKY_HANDLE, password: BSKY_APP_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Auth failed: ${res.status}`);
  const data = await res.json();
  authToken = data.accessJwt;
  authorDid = data.did;
  console.log(`Authenticated as @${data.handle}\n`);
}

function parsePostUrl(url) {
  const parts = url.split('/');
  const rkey = parts.pop();
  const handle = parts[parts.length - 2];
  return { handle, rkey };
}

function buildFacets(text) {
  const urlRegex = /https?:\/\/[^\s,;!?)]*[^\s,;!?).]|workerowned\.info[^\s,;!?.)]*/g;
  const facets = [];
  let match;
  while ((match = urlRegex.exec(text)) !== null) {
    const linkText = match[0];
    const linkUrl = linkText.startsWith('http') ? linkText : `https://${linkText}`;
    const charsBefore = text.slice(0, match.index);
    const byteStart = Buffer.from(charsBefore, 'utf8').length;
    const byteEnd = byteStart + Buffer.from(linkText, 'utf8').length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: linkUrl }],
    });
  }
  return facets;
}

// @handle.domain mentions need the account's DID, or they post as plain text and don't notify
async function buildMentionFacets(text) {
  const mentionRegex = /(?<![\w@.])@((?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*)/gi;
  const facets = [];
  for (const match of text.matchAll(mentionRegex)) {
    const res = await fetch(`${API}/com.atproto.identity.resolveHandle?handle=${match[1]}`);
    if (!res.ok) throw new Error(`Can't resolve mention @${match[1]}: ${res.status}`);
    const { did } = await res.json();
    const byteStart = Buffer.byteLength(text.slice(0, match.index), 'utf8');
    facets.push({
      index: { byteStart, byteEnd: byteStart + Buffer.byteLength(match[0], 'utf8') },
      features: [{ $type: 'app.bsky.richtext.facet#mention', did }],
    });
  }
  return facets;
}

async function resolvePost(url) {
  const { handle, rkey } = parsePostUrl(url);
  const didRes = await fetch(`${API}/com.atproto.identity.resolveHandle?handle=${handle}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const { did } = await didRes.json();
  const uri = `at://${did}/app.bsky.feed.post/${rkey}`;
  const postRes = await fetch(`${API}/app.bsky.feed.getPosts?uris=${encodeURIComponent(uri)}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const postData = await postRes.json();
  const post = postData.posts[0];
  // If the target is itself a reply, keep its thread root so ours threads correctly
  const root = post.record.reply?.root ?? { uri: post.uri, cid: post.cid };
  return { parent: { uri: post.uri, cid: post.cid }, root };
}

async function postReply(text, parent, root) {
  const facets = [...buildFacets(text), ...await buildMentionFacets(text)];
  const record = {
    $type: 'app.bsky.feed.post',
    text,
    facets,
    createdAt: new Date().toISOString(),
    reply: {
      root,
      parent,
    },
  };

  const res = await fetch(API + '/com.atproto.repo.createRecord', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo: authorDid, collection: 'app.bsky.feed.post', record }),
  });

  if (!res.ok) throw new Error(`Post failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const rkey = data.uri.split('/').pop();
  return `https://bsky.app/profile/iesai.bsky.social/post/${rkey}`;
}

function fmtWait(ms) {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${(m / 60).toFixed(1)}h` : `${m}m`;
}

async function main() {
  if (REPLIES.length === 0) {
    console.log('No replies defined. Add entries to the REPLIES array.');
    process.exit(0);
  }

  const sent = new Set(loadSent());
  const unsent = REPLIES.filter(r => !sent.has(r.url));

  if (unsent.length === 0) {
    console.log('All replies already sent.');
    process.exit(0);
  }

  console.log(`${unsent.length} unsent of ${REPLIES.length} total (gap: ${GAP_MINUTES}m)\n`);

  if (DRY_RUN) {
    for (const [i, reply] of unsent.entries()) {
      console.log(`[${i + 1}] ${reply.url}`);
      console.log(`    ${reply.text.slice(0, 120)}...`);
      if (SEND_ALL && i < unsent.length - 1) console.log(`    ⏳ wait ${gapFor(i)}m`);
    }
    console.log('\n(dry run — nothing sent)');
    process.exit(0);
  }

  await authenticate();

  const toSend = SEND_ALL ? unsent : [unsent[0]];

  for (const [i, reply] of toSend.entries()) {
    const facets = buildFacets(reply.text);
    console.log(`Resolving: ${reply.url}`);
    console.log(`Links detected: ${facets.map(f => f.features[0].uri).join(', ') || 'none'}`);
    const { parent, root } = await resolvePost(reply.url);
    const postedUrl = await postReply(reply.text, parent, root);
    console.log(`Posted: ${postedUrl}`);
    console.log(`Text: ${reply.text}\n`);

    // Track sent
    sent.add(reply.url);
    saveSent([...sent]);

    // Wait between replies (skip after last one)
    if (SEND_ALL && i < toSend.length - 1) {
      const waitMs = gapFor(i) * 60 * 1000;
      console.log(`⏳ Waiting ${fmtWait(waitMs)} before next reply...`);
      await new Promise(r => setTimeout(r, waitMs));
      // Access tokens expire after ~2h, so log in again after each wait
      await authenticate();
    }
  }

  const remaining = REPLIES.length - sent.size;
  console.log(`Done. ${remaining > 0 ? `${remaining} replies remaining — run again to continue.` : 'All replies sent!'}`);
}

main().catch(console.error);
