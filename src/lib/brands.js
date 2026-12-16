// Titles and descriptions for the brand pages, shared by the pages and scripts/prerender.mjs
export function listStores(names) {
  if (names.length < 2) return names[0] || ''
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
}

export const brandTitle = b => `${b.name} from Employee-Owned Stores, Not Amazon | Worker Owned`
export const brandDescription = b => {
  const many = b.stores.length > 1
  return `Buy ${b.name} from ${listStores(b.stores.map(s => s.name ?? s))}, ${many ? 'stores' : 'a store'} owned by ${many ? 'their' : 'its'} employees. Skip Amazon: every link goes straight to the store.`
}

export const BRANDS_TITLE = 'Big Brands from Employee-Owned Stores, Not Amazon | Worker Owned'
export const BRANDS_DESCRIPTION = 'Nike, Patagonia, YETI, Neutrogena, Nature Made, Big Green Egg, LEGO and more, sold by stores owned by their employees. Skip Amazon: every link goes straight to the store.'

// Sections of /brands, in order. A brand can sit in several.
export const BRAND_CATEGORIES = [
  { slug: 'clothing', label: 'Clothing & shoes' },
  { slug: 'outdoor', label: 'Outdoors & sports' },
  { slug: 'sunglasses', label: 'Sunglasses' },
  { slug: 'kitchen', label: 'Kitchen & grilling' },
  { slug: 'food', label: 'Food & drink' },
  { slug: 'health', label: 'Health & pharmacy' },
  { slug: 'beauty', label: 'Beauty & personal care' },
  { slug: 'kids', label: 'Toys & kids' },
  { slug: 'tech', label: 'Electronics & home' },
]
