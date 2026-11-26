// MOCK DATA — table: product_reviews (D13). One rating per delivered order item (BR-12), 1–5 stars.
// Replace with: SELECT r.*, u.full_name AS buyer_name FROM product_reviews r JOIN users u ON u.id = r.buyer_id
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

const COMMENTS = [
  'Beautiful work, even better in person.',
  'Carefully packed and arrived on time.',
  'You can feel the hands that made it.',
  'Exactly as described. Will order again.',
  'A lovely gift — the story card was a nice touch.',
  'Great quality for the price.',
];

// [product_id, rating, age in days]
const ROWS = [
  ['olive-moon-vase', 5, 140], ['amber-clay-vase', 5, 120], ['red-clay-pitcher', 5, 95], ['basalt-bowl-collection', 5, 70],
  ['speckled-side-plates-set-of-4', 5, 55], ['olive-moon-vase', 5, 44], ['amber-clay-vase', 5, 41], ['red-clay-pitcher', 4, 39],
  ['basalt-bowl-collection', 5, 38], ['olive-moon-vase', 5, 37], ['sand-dune-vase', 5, 150], ['qena-clay-water-jug', 5, 135],
  ['qena-clay-water-jug', 5, 76], ['qena-clay-water-jug', 4, 43], ['black-qena-vessel', 5, 110], ['sand-ripple-plate-set', 4, 80],
  ['terracotta-bud-vases-set-of-2', 5, 62], ['nile-wave-vase-pair', 5, 130], ['cloud-serving-set', 4, 90],
  ['stone-gray-dinner-plates-set-of-4', 5, 60], ['speckled-fayoum-jar', 5, 100], ['tunis-village-tea-set', 5, 75],
  ['pearl-drop-necklace', 4, 50], ['swirl-coffee-cups-pair', 5, 85], ['wooden-toy-train', 5, 65],
  ['embroidered-diamond-cushion-cover', 5, 120], ['sinai-diamond-runner-80-x-250-cm', 5, 70], ['striped-bedouin-blanket', 4, 45],
  ['nested-walnut-bowls-set-of-3', 5, 115], ['turned-teak-vases-set-of-3', 5, 58], ['heart-cutting-board', 5, 98],
  ['leaf-serving-board', 4, 52], ['hammered-disc-cuff', 5, 105], ['twisted-gold-hoops', 5, 48], ['knot-cuff-bracelet', 5, 168],
  ['wave-cuff-bracelet', 5, 160], ['labradorite-drop-earrings', 4, 151], ['sunburst-coin-necklace', 5, 142],
  ['coiled-gold-ring', 5, 133], ['stacking-ring-set', 5, 126], ['knot-cuff-bracelet', 5, 117], ['layered-necklace-trio', 5, 109],
  ['pav-link-pendant-necklace', 4, 100], ['wave-cuff-bracelet', 5, 92], ['coiled-gold-ring', 5, 84], ['labradorite-drop-earrings', 5, 73],
  ['stacking-ring-set', 5, 64], ['sunburst-coin-necklace', 5, 53], ['knot-cuff-bracelet', 4, 40], ['hammered-disc-cuff', 5, 33],
  ['ivory-kilim-120-x-170-cm', 5, 88], ['kilim-throw', 4, 46], ['ruby-bokhara-rug-120-x-180-cm', 5, 125],
  ['medallion-wool-rug-160-x-230-cm', 5, 66],
];

module.exports = ROWS.map(([productId, rating, age], i) => ({
  id: 'r-' + (i + 1),
  order_item_id: 'oi-' + (9000 + i * 7),
  product_id: productId,
  buyer_id: i % 2 === 0 ? 'u-laila' : 'u-salma',
  rating,
  comment: COMMENTS[(i + 1) % COMMENTS.length],
  created_at: daysAgo(age - 6),
}));
