"""Point Patagonia products at patagonia.com (US) instead of patagonia.com.au.

The original scrape (scrape_patagonia_au.py) used the Australian Shopify
store, so links went to Australia and prices were in AUD. patagonia.com
blocks scripts, so the US data was read in a real browser (Dec 18 2026):
each style number's US page (patagonia.com/product/x/<style>.html redirects
to the real address), its lowest US price and whether any variant is in
stock. It is saved in ../patagonia_us.txt as style|path|price|instock;
"style|-" means the style isn't sold in the US.

This rewrites site/public/data/search.json in place: US address, US price,
US stock for every Patagonia product, and drops products not sold in the US
(or with no style number to look up). Images stay on Shopify's CDN.
Several AU colors of one style become one US product page.
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SEARCH = os.path.join(ROOT, 'site', 'public', 'data', 'search.json')

us = {}
for line in open(os.path.join(ROOT, 'patagonia_us.txt')):
    for rec in line.strip().split(';'):
        if not rec:
            continue
        parts = rec.split('|')
        us[parts[0]] = None if parts[1] == '-' else (parts[1], float(parts[2]), parts[3] == '1')

d = json.load(open(SEARCH))
pi = next(i for i, s in enumerate(d['s']) if s['n'] == 'Patagonia')
store = d['s'][pi]
if 'patagonia.com.au' not in store.get('up', ''):
    raise SystemExit('Patagonia already points at the US site')
store['up'] = 'https://www.patagonia.com/product/'

kept, dropped, seen = [], 0, set()
for p in d['p']:
    if p[0] != pi:
        kept.append(p)
        continue
    m = re.search(r'-(\d{5})(?:-|$)', p[4]) or re.search(r'-(bk\d{3})-', p[4])
    hit = us.get(m.group(1).upper()) if m else None
    if not hit:
        dropped += 1
        continue
    path, price, stock = hit
    # One US page per style: keep the first color of each
    if path in seen:
        dropped += 1
        continue
    seen.add(path)
    p[2] = price
    p[4] = path + '.html'
    p[5] = 1 if stock else 0
    kept.append(p)

d['p'] = kept
with open(SEARCH, 'w') as f:
    json.dump(d, f, separators=(',', ':'))
print(f'Patagonia: {len(seen)} US products kept, {dropped} rows dropped')
