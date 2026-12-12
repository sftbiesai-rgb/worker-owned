// Food & Drink catches a lot that isn't food: whole-store defaults (a creamery's
// T-shirts) and flavor words in pharmacy titles ("Cocoa Butter" deodorant).
// sectionForFood(p) says where such a product belongs, or null to leave it.
// The first matching rule wins.

const APPAREL = 'Apparel', HOME = 'Home Goods & Services', CARE = 'Personal Care', BOOKS = 'Books'
const GAMES = 'Games', SPORT = 'Sporting Goods & Outdoors', TEA = 'Coffee & Tea'

// Fees, donations and store cards that shops list as products.
const NOT_A_PRODUCT = /^(service fee \d+|brine fee|temporary hold|order protection|savedby order protection|shipaid delivery guarantee|add on donation|round up donation|bundle builder|hand-tied bow)$/i
export const isFeeListing = p => NOT_A_PRODUCT.test((p.title || '').trim())

const GIFT_CARD = [/\b(gift cards?|gift code|gas card|money card|butcher bucks|gift certificate)\b/i, HOME]
const WEAR = [/\b(t-?shirts?|shirts?|tees?|tank(?: top)?|hoodies?|sweatshirts?|sweatpants|crewneck|hats?|beanies?|baseball cap|socks?|onesies?|bodysuit|scarf|winter gloves|boxer briefs|jogger pants|flannel pants|pajamas?|sandals?|wedge shoe|slip ons?|totes?|tote bag|bandanas?|bib|fuzzy socks)\b/i, APPAREL]
const BOOK = [/\b(books?|cookbooks?|paperback|hardcover|booklet|almanac)\b/i, BOOKS]

const RULES = {
  'Thrifty White Pharmacy': [
    [/\b(thick-it|food colors?|food color|flavoring oils|simple syrup|epsom)\b/i, t => /epsom/i.test(t) ? CARE : null],
    [/\b(tea set|yo yo|poker chips|fisher price|recorder|engrave art)\b/i, GAMES],
    [/\bcoffee filters\b/i, TEA],
    [/\b(baking dish|storage zipper|whisk|spatula|dough roller|pie weight|cookie disk|scoop|melting bottles|treat bags|shower curtain|sponge|yarn|snack keeper)\b/i, HOME],
    [/\b(ensure|glucerna|pediasure)\b/i, null],
    [/\b(mentholatum|mckesson|mucinex|gillette|dr\.? teal'?s|21st century|sundance|nyquil|old spice|palmer's|k-y|colgate|benefiber|vicks|crest|citrucel|applied nutrition|secret|vo5|mason natural|soltice|cococare|biotene|vaseline|cold-eeze|biore|betasept|olly|nature's (?:blend|truth)|tom's of maine|summer's eve|tiger balm|chloraseptic|garnier|act dry mouth|st\. ives|conti castile|covergirl|luden's|pura d'or|halls|loratidine|sinful|metamucil|ricola|head & shoulders|revlon|kerasal|zarbee's|maui moisture|nexcare|softsoap|tecnu|nivea|olay|fanci-full|jaw clip)\b/i, CARE],
  ],
  'Mast General Store': [
    [/^walnut creek|^spicewalla/i, null],
    [/\b(sled)\b/i, SPORT],
    [/\b(kitchen & bbq|dishtowels?|dishcloths?|apron)\b/i, HOME],
    [/\bcandy girl lip\b/i, CARE],
    WEAR,
    [/^barefoot baby/i, APPAREL],
    [/\b(naked bee|burt's bees|mixologie (?!cashmere)|poppy & pout|bag balm|anti-chafe|shower steamer|bath bomb|soap|body (?:lotion|balm)|lip balm|lotion)\b/i, CARE],
    [/\b(gift card with|notepad|jotter|pocket note|boxed ca|boxed cards|candle|led pillar|room spray|trinket dish|glass decoration|enamel oval tray|fragranced fire)/i, HOME],
    [/\b(adventure medical|camjam|jetboil|msr|gsi outdoors|mountain house|alpineaire|jameson woodworks|knife kit|spyderco|fixed blade|selkirk|pickleballs?(?: set)?)\b/i, t => /butter knife/i.test(t) ? HOME : SPORT],
    [/\b(dog toy|doy toy|dog treats|wonder bark|licking emat|dog biscuit mold|small seed)\b/i, HOME],
    [/\b(plush|squishy|toys?|puzzle|playing cards|paint by number|art by numbers|fun box|candy land|cuddle toys|craft kit|glow)\b/i, GAMES],
    [/\b(ginsburg's j|bob ross hap)/i, null],
    [/\b(cookbook|book|curate: authentic|art of mixology|foraging for wild|baking yesteryear)\b/i, BOOKS],
    [/\bcoffee (?:and wine|toffee)\b/i, t => /toffee/i.test(t) ? null : HOME],
    [/\b(tea infuser|pour over|coffee|java|jamaican me crazy|smoky mountain blend g|house blend)\b/i, TEA],
    [/\b(shakers?|salt (?:and|&) peppe?r? ?s?h?a?k?|salt an$|salt cellar|butter (?:keeper|dish|spreader|knife)|better butter|cookie (?:cutters?|scoop)|mini scoop|scrub cloth|snackle|animal snack|dressing (?:bottle|mixer)|treat box|rolling pin|heart rol|paisley r|brownie s|silicone|honey (?:dipper|pot|dispenser)|jam spoon|barrel (?:with lid|reusable)|candy tree|food jar|stretch food)\b|^harold import/i, HOME],
    [/\btea\b(?! time)/i, TEA],
  ],
  'Frontier Co-op': [
    [/\b(tea filters?|bombilla)\b/i, TEA],
    [/\b(capsules|vitamin c|magnesium citrate|menthol crystals|dead sea salt|beeswax|for craft use)\b/i, CARE],
    [/curved-shoulder jar|zipper seal bags/i, HOME],
    [/^(?!frontier)/i, HOME],
    [/\btea\b(?! bag cut)|\byerba mate\b/i, TEA],
  ],
  'King Arthur Baking Company': [
    GIFT_CARD,
    [/\b(oven (?:mitt|gloves)|apron|towels?)\b/i, HOME],
    [/mixes and tote|caramel gift bag|dry milk & canister|dream machine flavor/i, null],
    [/food storage|pie carrier|piping set|sourdough home/i, HOME],
    WEAR,
    [/big book of bread starter|cookbook|\bthe book of p\w*(?! starter)|big book of b(?!read (?:companion|starter))|baker's companion|cookie companion|big book of bread companion|whole grain baking|baking school: lessons|sweet & salty! king/i, BOOKS],
    // A mix sold with its pan is still a mix.
    [/\b(mix|flour|starter|cake with|kit|bread bundle)\b(?! (?:sheets?|keeper|bucket|storage|scraper|sack|whisk))/i, t => /mixer|ankarsrum|pasta roller|flour (?:bucket|storage)|for beginners|batter whisk|book/i.test(t) ? HOME : null],
    [/\b(pans?|rolling pins?|wheel|whisks?|canisters?|knife|scoops?|bags?|torch|scraper|spoons?|cups(?! )|cups and|containers?|scales?|thermometer|thermapen|cutters?|bowls?|chopula|brotform|banneton|bannetons|peel|rack|stand|lifters?|lifter|sheets?|boxes|rings?|lame|steel|toaster|buckets?|blender|rocker|spatulas?|microwave|dutch oven|crock|braiser|lids?|covers?|proofer|shelf|tray|brush|baker$|skillet|griddle|peels?|machine|maker|paddle|attachment|mixer|beaters?|couche|timestick|duster|stone|toppers?|liners?|strips|server|mat|molds?|mold|keeper|parchment|papers|mug|griddle|kettle|frother|press|processor|waffle make\w*|riser|sheeter|oven|shell|cloche|beaker|holder|cutting board|saver|covered baker|tool set|cooker|dough-rising|stackable set|air fryer|pouch|shield|whisk set|pizza station|rolling mat|cutter attachme\w*|popovers set|baking set|keeper set|measuring cups?|pasta roller|baking cups|bread baking b\w*)\b/i, t => /pouch of|hot chocolate|candied|spray/i.test(t) ? null : HOME],
    [/\b(for beginners|intro to|at home|101|baking class|techniques|from scratch|workshop|intermediate|bread baking basics|brunch bakes|pasta night|how to make|extra flaky croissants|holiday cookie classics|baking a classic|gluten-free bread baking|^biscuits and scones$)\b/i, HOME],
  ],
  'Cabot Creamery': [
    GIFT_CARD,
    [/\bapron\b/i, HOME],
    WEAR,
    [/\bultimate charcu/i, BOOKS],
    [/\b(tray|mug|magnet|snuggler|nalgene|dog|cabot x play|vault|sticker|keychain|boska|cheese bags|pin variety|cleaver|cutting board)\b/i, HOME],
  ],
  'Coraçao Chocolate': [GIFT_CARD, WEAR, [/\b(tumbler|ceramic cups|camp mug)\b/i, HOME]],
  'Maine Coast Sea Vegetables': [
    GIFT_CARD,
    [/\bapron\b/i, HOME],
    [/celebration cookbook gift set|^gift bag/i, null],
    [/recipe book|cookbook|paperback|hardcover|booklet/i, BOOKS],
    [/\b(shampoo|bath|hair oil|facial|body (?:oil|polish|cream)|soap(?! dish)|lip balm|face mask|salve|hand cream|sea scrub)\b/i, CARE],
    [/\b(sticker|soap dish|for dogs|for plants)\b/i, HOME],
    [/\btea\b/i, TEA],
    WEAR,
  ],
  "Stewart's Shops": [
    GIFT_CARD,
    [/\b(whole bean|bagged coffee|s-cup)\b/i, TEA],
    [/\blip balm\b/i, CARE],
    [/\b(plush|building block|playing cards)\b/i, GAMES],
    [/\b(sock pack|friendship bracelets|shoe charms)\b/i, APPAREL],
    WEAR,
    [/./, HOME],
  ],
  'Taharka Brothers Ice Cream': [GIFT_CARD],
  "Grass Roots Farmers' Cooperative": [GIFT_CARD],
  'Divine Chocolate': [],
  'Real Pickles': [[/^(hats|shirts)$/i, APPAREL]],
  'The Local Butcher Shop': [
    GIFT_CARD,
    [/\bapron\b/i, HOME],
    WEAR,
    [/\bgood meat book\b/i, BOOKS],
    [/\btallow (?:soap|balm|lip balm)\b/i, CARE],
    [/\b(class|demo|pork skin chew|organ-bone|pet treats|dried pig|insulated|skillet|thermometer|charcoal|skewers|ice pack|sponges|twine|brine bag)\b/i, HOME],
  ],
  'Sow True Seed': [
    GIFT_CARD,
    [/^(the seed (?:underground|detective)|saving seeds|starting seeds|the garlic companion|the whole okra|the organic seed grower|the complete guide)/i, BOOKS],
    [/\blip salves?\b/i, CARE],
    [/\b(postcards|seed starting trays|sprouting seed jar|seed sower|nail brush|magnet|mug|apron|sticker|in person class)\b/i, HOME],
    [/\b(hat(?! seeds)|beanies|t-shirt|tank top|hoodie)\b/i, APPAREL],
    [/crocus bulbs|wildflower collection/i, null],
    // Seeds, plants, starts and mushroom kits stay: they're under Seeds & Garden.
    [/\bseeds?\b(?! (?:mat|saving|to seed))(?!.*\b(?:guide|book)\b)|\b(?:starts|plants|crowns?|rhizomes?|tubers|shallots|cover crop|grow mushroom kit|log starter kit|plugs?|onions|garlic|potato(?:es)?|slips|edamame|shelling pea)\b(?!.*\b(?:feed the|primer)\b)/i, null],
    [/well seasoned|golden milk|hot chocolates|sippin' chocolate|elderberry syrup|fire cider|jams and spreads/i, null],
    [/^(victuals|world of rot|printing from the garden|the backyard homestead|the creative vegetable|the new natural|the mycelial healer|epic tomatoes|gaia's garden|crop stories|the greenhouse|the wildlife|roots, shoots|growing vegetables in|what we sow|we are the ark|no till|following the herbal|the milkweed|the art of ferm|mushrooms of|lawns into|the beginner's guide|year-round indoor|the southeast native|grow great|herbs for common|100 plants|homegrown herbs|the regenerative|plant partners|grow your soil|rosemary gladstar|vegetable gardening in|organic mushroom farming|the old farmer)/i, BOOKS],
    [/\b(hand scrub|knuckle wax|deodorant|everyday oil|moisturizer|serum|hand-aid|soap bars|insect repellent)\b/i, CARE],
    [/\b(puzzles|tattoos?|natur?etats)\b/i, GAMES],
    [/\bgarden(?:ing)? gloves|gloves by|work gloves|tool belt|towels?|napkin/i, HOME],
    WEAR,
    [/./, HOME],
  ],
}

export function sectionForFood(p) {
  const title = p.title || ''
  if (p.store_name === 'Scheels All Sports') {
    return (p.tags || []).some(t => /^home & yard > food & drink > (?:coffee|tea)\b/i.test(t)) ? TEA : null
  }
  for (const [re, to] of RULES[p.store_name] || []) {
    if (re.test(title)) return typeof to === 'function' ? to(title) : to
  }
  return null
}
