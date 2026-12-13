// The homepage pick groups and their full pages (/picks/<slug>).
// Items live in public/data/featured.json, matched by their `pick` field.
// Used by the homepage, PicksPage and scripts/prerender.mjs.
export const PICK_GROUPS = [
  { slug: 'hits', label: 'The Hits', allLabel: 'All Hits', description: 'Big brands and favorites you can buy from worker-owned and employee-owned stores.' },
  { slug: 'staff', label: 'Staff Picks', allLabel: 'All Staff Picks', description: 'Our own favorites from worker-owned and employee-owned stores.' },
  { slug: 'cool', label: 'Cool', allLabel: 'All Cool Stuff', description: 'Cool finds from worker-owned and employee-owned stores.' },
  { slug: 'movement', label: 'Movement', allLabel: 'All Movement Picks', description: 'Books, music and more for the movement, from worker-owned and employee-owned stores.' },
]

export const picksTitle = g => `${g.allLabel} | Worker Owned Marketplace`
