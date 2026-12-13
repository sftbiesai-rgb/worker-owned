// Stores often get one category for their whole catalog, so a magazine's
// T-shirts land in Media and a record shop's Funko Pops in Music. Pharmacy and
// general-store titles also trip keyword rules ("Carbon Fiber Knife" as a fiber
// supplement). sectionForMisfiled(p) says where such a product belongs, or null
// to leave it. Rules are [title pattern, section] per store and current
// section; the first match wins, and a null section means "leave it here".

const APPAREL = 'Apparel', HOME = 'Home Goods & Services', CARE = 'Personal Care', BOOKS = 'Books'
const GAMES = 'Games', SPORT = 'Sporting Goods & Outdoors', FOOD = 'Food & Drink', TECH = 'Tech & Software'
const ART = 'Art & Prints', MUSIC = 'Music', MEDIA = 'Media & Publishing', COFFEE = 'Coffee & Tea', MOVIES = 'Movies & TV'

const SHIRTS = /\b(t-? ?shirts?|tees?|hoodies?|sweatshirts?|crewneck|beanies?|(?:bucket|trucker|dad) hat|tank top|long sleeve|wired shirt|socks|tote(?:s| bags?)?|carryall bag)\b/i
const TRINKETS = /\b(stickers?|keychains?|pins?|magnets?|pint glass|can glass|growler|lighter|napkins|tablecloth)\b/i

const COFFEE_RULES = [
  [/\bbundle\b/i, null],
  [SHIRTS, APPAREL],
  [TRINKETS, HOME],
  [/\b(mugs?|tumbler|milk glass)\b/i, HOME],
  // Drinking chocolate stays: Coffee & Tea has a Chocolate & Cocoa filter.
  [/\b(hot (?:chocolate|cocoa)|cocoa|coffee|seminar|display shipper)\b/i, null],
  [/\b(chocolate|almonds|cashews|dried mango|olive oil)\b/i, FOOD],
]

const THRIFTY_CARE = [
  [/\b(band-aid|nexcare|mckesson|futuro|covergirl|kiss powerflex|sinful colors|nail|brow|eye ?liner|eye pencil|lip|makeup|surgical|abdominal|denture|compression|diabetic|medical|therapeutic|support|hearing aid|patch(?:es)?|deodorant|deodorizers deodor|toothbrush|ear candles)\b/i, null],
  [/\b(batter(?:y|ies))\b/i, TECH],
  [/\b(crayons?|playing cards|perler|paint[- ]by[- ]number|color wonder|activity (?:kit|bucket)|model car|bath toys?)\b/i, GAMES],
  [/\b(hot wheels|holster set|tool belt|jump rope|wiffle|silly straw|kazoo|kaleidoscope|paratrooper|u\.s\. soldiers|dinosaur figures|water colors|sling shot|john deere 10 piece|handcuffs)\b/i, GAMES],
  [/\b(wrigley|hubba bubba|clove gum|twizzlers|life savers)\b/i, FOOD],
  [/\b(basketball|football)\b/i, SPORT],
  [/\b(socks?|panty hose|knee high's hose|t-shirts? 3-pack|briefs 3-pack)\b/i, APPAREL],
  [/\b(calculator|cleaning sponge|tape dispenser|seam ripper|command adhesive|nordic ware|inflating pump|bubble wrap|mouse traps|adhesive putty|conical strainer|river pebbles|memory zots|party favors|saran wrap|mattress covers|balloons?|bead necklace|beverage napkin|doilies|lollipop sticks|shower curtain|garbage bags?|freezer bags?|lunch bag, brown|suit bag|laundry bag|wire hanger|clothespins|fleece duster|tarnish remover|metal polish|egg ring|polethylene cutting board|alarm clock|padlock|outlet|embroidery|crochet|knitting|(?:yarn|woven|denim) needles?|loopers|plain gems|poly fill|craft sticks|scrapbook|fray check|spray adhesive|velcro|gorilla tape|packaging tape|post[- ]it|correction fluid|chalk|dry erase|key (?:tag|identifiers)|address labels|mailing labels|mailer|paper punch|wood ruler|mouse pad|sandpaper|command .*hook|epoxy)\b/i, HOME],
  [/\b(yarn|glue|envelopes?|photo (?:albums?|corners)|pocket post bound|markers?|sharpie|pens?|pencils?|copy paper|file folders?|filing|stapler|staples|scissors|rag snips|acrylic paint|ceramcoat|fabric paint|kids paint|paint markers?|testors|avery|index cards|notebook|tablet, 1\/2|rubber cement|tape measure|poster strips|trash bags|bleach|air freshener|glade|raid|detergent dishwasher|counterfeit detector|knife sharpener|lamp oil|oil lamp|lamplight|light bulbs?|extension cord|flashlight|lysol|clorox)\b/i, HOME],
]

const MAST_CARE = [
  [/\b(iron on patch|gear patch|lens cloth|wall calendar|baby card|soap dish|jar (?:mat|openers?)|creamer|ice cream (?:spade|scoop)|wall thermo\w*|steak thermometers|instant read|pastel tray|dog shampoo|laundry detergent|degreaser|oxygen bleach|stainless steel soap)\b/i, HOME],
  [/\b(knife|knives|sleeping bag|trekking poles|fire starter|carabiner|replaceable blades|zip-o-gage|optics case|razor lite|(?:klean kanteen|camelbak).*)\b/i, t => /lip balm/i.test(t) ? null : SPORT],
  [/\b(duck toy|duck bath toy|wind up diver|slip 'n slide)\b/i, GAMES],
  [/\b(dubai pistachio|infused honey|elderberry tea|instant meal|alpineaire)\b/i, t => /alpineaire|instant meal/i.test(t) ? SPORT : FOOD],
  [/\bfield guide\b/i, BOOKS],
  [/\bpower bank\b/i, TECH],
  [/\b(soap|lotion|balm|cologne|perfume|cough|shaving|shave|sunscreen|body wash|bath bomb|shower steamer|adventure medical|pain relief|lip (?:tint|gloss|shimmer|glaze|potion|care)|naked bee|itch cream|pacifier|renovating cream)\b/i, t => /renovating cream/i.test(t) ? HOME : null],
  [/\b(shirts?|t-shirts?|jackets?|coat|parka|vest|hoodie|hood|pants|jeans|joggers|bathrobe|sandals|flip flops|shoes?|clogs|booties|mittens|gloves|scarf|beanie|sweater|onesies?|headband|top|socks|backpack|crossbody|sling|wallet|sunglasses|mock neck|newborn baby|knitwear|wearable throw|barefoot baby|old school wide leg)\b/i, APPAREL],
]

const RULES = {
  [MEDIA]: {
    'Strange Matters Magazine': [[/\btees?\b|\btote\b/i, APPAREL], [/\bmug\b/i, HOME]],
    RADIX: [
      [/\btote\b/i, APPAREL],
      [/\b(sticker|(?:note|thank you) card|notebook|notepads|gift tag|postcard)\b/i, HOME],
      [/\b(posters?|broadside)\b/i, ART],
      [/./, BOOKS],
    ],
  },
  [BOOKS]: {
    'Bull Moose': [
      [/^(?:(?:mini|boat|handy|lunch|tiny) )?tote(?: bag)?(?: charm)?\/|^(?:women's |men's )?(?:crew )?socks?\/|^out of print\/.*\bsocks\b/i, APPAREL],
      [/^(?:stickers?|sticker (?:set|sheet)|enamel pin(?: set)?|keychain|lunch bag|notebook pouch|(?:kraft )?(?:layflat |pocket )?notebook|journal|studio ghibli (?:plush )?(?:journal|notebook))\//i, HOME],
      [/^(?:plush toy|blind box|funko pop!|crochet kit)\//i, GAMES],
      [/jigsaw puzzle(?! book)/i, GAMES],
      [/^wired headphones\//i, TECH],
      [/^lip balm\//i, CARE],
    ],
    'PM Press': [
      [/\b(tote bag|tote$|beanie|football scarf|t-shirt|hoodie)/i, APPAREL],
      [/\bmug\b|^vinyl magnet|\bmagnet$|\b(?:enamel pin|sticker|sew-on patch)\b/i, HOME],
      [/jigsaw puzzle/i, GAMES],
    ],
    'Verso Books': [[/\bt-shirt$|\btote bag$/i, APPAREL]],
    'Microcosm Publishing': [
      [/\bbook\b|\bjournal\b/i, null],
      [/\bposter!?$/i, ART],
      [/\b(?:note ?cards?(?: set)?(?:: volume \d)?|sticker(?: (?:pack|set|sheet))?|stickers|magnet|patch(?:es)?!?|enamel pin|keychain|mug)$/i, HOME],
      [/\btote(?: bag)?$/i, APPAREL],
      [/\bpiece (?:jigsaw )?puzzle\b/i, GAMES],
    ],
    'Mast General Store': [
      [/\b(notecards|spiral (?:pocket |extra large )?(?:spiral )?no\w*|notebook|decomposition)\b/i, HOME],
      [/\bknife$/i, SPORT],
    ],
  },
  [APPAREL]: {
    'Worx Printing — Shop': [[/mondragon principles/i, ART]], // postcards
    'PM Press': [
      [/^paper bullets/i, BOOKS],
      [/^poster - /i, ART],
      [/\b(sew-on patch|sticker|pin|magnet)\b/i, HOME],
    ],
    'Bull Moose': [[/^(?:enamel pin|bull moose (?:sticker|magnet)|puffy picnic blanket)\//i, HOME]],
  },
  [MUSIC]: {
    'Zia Records': [
      [/^(?:pop! |funko|vinyl figure\/|action figure\/)/i, GAMES],
      [/^(?:t-shirt|hoodie|socks)\b.*\/|\bankle socks\b/i, APPAREL],
      [/^coloring book\/|@paperback/i, BOOKS],
      [/@(?:blu-?ray|dvd)[^@]*@(?:pg|pg13|r|g)(?:\/|$)|\(criterion collection\)/i, MOVIES],
    ],
  },
  [MOVIES]: {
    'Bull Moose': [[/^(?:lunch bag|masking tape|studio ghibli (?:(?:plush )?journal|sketchbook))\/|^studio ghibli\/.*(?:erasers|pencils)$/i, HOME]],
  },
  [ART]: {
    'PM Press': [[/jigsaw puzzle/i, GAMES], [/^(?!poster\b|.*postcard set)/i, BOOKS]],
  },
  [SPORT]: {
    'Cane Creek Cycling Components': [[SHIRTS, APPAREL]],
    'Independent Fabrication': [[SHIRTS, APPAREL], [/\b(patch|sticker pack)\b/i, HOME]],
    "Landry's Bicycles": [[/\b(t-shirt|hoodie)\b/i, APPAREL]],
    'Deutsche Optik': [[/\bgicl[ée]e print\b|stanley meltzoff/i, ART], [/\bhandbook\b/i, BOOKS], [/\b(wool blanket|boot scraper|rope keychain)\b/i, HOME], [/\b(pants|shirt|tote bag)\b/i, APPAREL]],
    'Scheels All Sports': [[/^hydro flask .*food container/i, HOME]],
  },
  [HOME]: {
    // The Apparel cleanup doesn't recognize these as clothing.
    'Mast General Store': [[/\b(bathrobe|flip flops|glen canyon sling)\b/i, APPAREL]],
    "Handwork — Ithaca's Artisan Cooperative": [
      [/\b(tote|beanie|bandana)\b/i, APPAREL],
      [/\b(?:art|gicl[ée]e|etching)\b.*\bprint\b|" print$/i, ART],
    ],
    'Artisans Cooperative': [
      [/\b(tote(?:\/bag)?|jacket|beanie|bandana head scarf)\b/i, APPAREL],
      [/\b(canvas print|block print|linocut print|mounted print|art print|giclee print)\b(?! card)/i, ART],
      [/\bzine\b/i, BOOKS],
    ],
    'Best Brushes': [[/\b(dog|duster)\b/i, null], [/\b(shampoo|soap on rope|lotion)\b/i, CARE], [/\bcoloring book\b/i, BOOKS]],
    'Thrifty White Pharmacy': [[/\b(makeup remover|neti pot|denture repair|eye wash|l'oreal|eyeglass lens|crutch|grab bar|glass dropper)\b/i, CARE]],
  },
  [GAMES]: {
    'Mast General Store': [
      [/\bslinky\b/i, null],
      [/\b(dog toy|decal)\b/i, HOME],
      [/\bjacket\b|^legacy hats/i, APPAREL],
    ],
  },
  [CARE]: {
    'Thrifty White Pharmacy': THRIFTY_CARE,
    'Mast General Store': MAST_CARE,
    'Palestinian Soap Cooperative': [[/\bhoodie\b/i, APPAREL], [/\bcandle\b/i, HOME]],
  },
}

const NOT_ROASTERS = new Set(['Scheels All Sports', 'Mast General Store', 'Thrifty White Pharmacy', 'Frontier Co-op'])

export function sectionForMisfiled(p) {
  const title = p.title || ''
  const rules = p.site_section === COFFEE && !NOT_ROASTERS.has(p.store_name)
    ? COFFEE_RULES
    : RULES[p.site_section]?.[p.store_name]
  for (const [re, to] of rules || []) {
    if (re.test(title)) return typeof to === 'function' ? to(title) : to
  }
  return null
}
