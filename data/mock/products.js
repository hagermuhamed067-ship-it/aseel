// MOCK DATA — tables: products + product_media (D4).
// Only the maker's price is stored here. The service-fee rate, fee amount and buyer price are NOT stored:
// lib/pricing.js derives them from the maker's type (BR-01, BR-02), exactly like the database's generated columns.
// Enum ProductStatus: draft | published | archived.
// AR (BR-09): ar_enabled is true only when ar_model_url points to a 3D model (.glb). Put the model files in /public/models.

const hoursAgo = (n) => new Date(Date.now() - n * 3600000).toISOString();
const slug = (s) => s.toLowerCase().replace(/[×]/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const DESCRIPTIONS = {
  1: 'Hand-thrown clay, fired in a traditional kiln and finished by hand. Every piece is one of a kind.',
  2: 'Carved and turned by hand, then finished with food-safe natural oil.',
  3: 'Shaped and polished by hand in small batches. Arrives in a gift box.',
  4: 'Hand-woven on a traditional loom using techniques passed down through generations.',
};
const MATERIALS = {
  1: 'Local clay, natural glaze',
  2: 'Solid hardwood, natural oil',
  3: 'Brass with gold finish, natural stones and pearls',
  4: 'Wool and cotton',
};

// [name, maker_id, maker_price, category_id, image, rank (newest = lowest), stock, in_exhibition, has_maker_story, dimensions, weight_kg]
const ROWS = [
  ['Olive Moon Vase', 'u-youssef', 864, 1, '/img/products/p01.jpg', 1, 8, false, true, '18 × 26 cm', 1.2],
  ['Sand Dune Vase', 'u-om-mohamed', 678, 1, '/img/products/p02.jpg', 2, 3, false, true, '16 × 24 cm', 1.0],
  ['Nile Wave Vase Pair', 'u-hassan', 1261, 1, '/img/products/p03.jpg', 3, 5, true, false, '14 × 30 cm each', 2.1],
  ['Speckled Fayoum Jar', 'u-mona', 1087, 1, '/img/products/p04.jpg', 4, 3, false, false, '20 × 22 cm', 1.4],
  ['Desert Bottle Trio', 'u-mona', 1174, 1, '/img/products/p05.jpg', 5, 8, false, false, '10–28 cm tall', 1.9],
  ['Terracotta Bud Vases, Set of 2', 'u-om-mohamed', 452, 1, '/img/products/p06.jpg', 6, 2, true, true, '8 × 14 cm each', 0.6],
  ['Amber Clay Vase', 'u-youssef', 809, 1, '/img/products/p07.jpg', 7, 3, false, true, '17 × 25 cm', 1.1],
  ['Stacked Pebble Vase', 'u-amr', 582, 1, '/img/products/p08.jpg', 8, 5, false, false, '12 × 22 cm', 0.9],
  ['Black Qena Vessel', 'u-om-mohamed', 1435, 1, '/img/products/p09.jpg', 9, 2, true, true, '26 × 34 cm', 2.4],
  ['Gray Pitcher & Cup Set', 'u-hassan', 1000, 1, '/img/products/p10.jpg', 10, 8, false, false, 'Pitcher 15 × 24 cm', 1.7],
  ['Tunis Village Tea Set', 'u-mona', 1609, 1, '/img/products/p11.jpg', 11, 2, false, false, 'Teapot 18 × 16 cm', 2.0],
  ['Red Clay Pitcher', 'u-youssef', 654, 1, '/img/products/p12.jpg', 12, 5, true, true, '14 × 22 cm', 1.0],
  ['Swirl Coffee Cups, Pair', 'u-amr', 354, 1, '/img/products/p13.jpg', 13, 2, false, false, '8 × 9 cm each', 0.5],
  ['Ribbed Stoneware Mugs, Pair', 'u-hassan', 400, 1, '/img/products/p14.jpg', 14, 4, false, false, '9 × 11 cm each', 0.7],
  ['Espresso Cups & Saucers, Set of 4', 'u-mona', 852, 1, '/img/products/p15.jpg', 15, 6, true, false, 'Cup 6 × 6 cm', 0.9],
  ['Two-Tone Tumblers, Pair', 'u-amr', 382, 1, '/img/products/p16.jpg', 16, 8, false, false, '8 × 10 cm each', 0.5],
  ['Stone Gray Dinner Plates, Set of 4', 'u-hassan', 1113, 1, '/img/products/p17.jpg', 17, 4, false, false, '27 cm diameter', 3.2],
  ['Sand Ripple Plate Set', 'u-om-mohamed', 1000, 1, '/img/products/p18.jpg', 18, 3, true, true, '26 cm diameter', 2.8],
  ['Speckled Side Plates, Set of 4', 'u-youssef', 782, 1, '/img/products/p19.jpg', 19, 6, false, true, '20 cm diameter', 2.0],
  ['Charcoal Dinner Plates, Set of 4', 'u-mona', 1200, 1, '/img/products/p20.jpg', 20, 4, false, false, '27 cm diameter', 3.2],
  ['Cloud Serving Set', 'u-hassan', 1696, 1, '/img/products/p21.jpg', 21, 3, true, false, 'Platter 34 × 22 cm', 2.6],
  ['Fayoum Mezze Platter Set', 'u-mona', 2087, 1, '/img/products/p22.jpg', 22, 5, false, false, 'Platter 38 × 26 cm', 3.0],
  ['Breakfast Tray & Cups Set', 'u-amr', 1600, 1, '/img/products/p23.jpg', 23, 7, false, false, 'Tray 36 × 24 cm', 2.5],
  ['Basalt Bowl Collection', 'u-youssef', 2000, 1, '/img/products/p24.jpg', 24, 3, true, true, '12–24 cm diameter', 3.4],
  ['Nested Walnut Bowls, Set of 3', 'u-ibrahim', 1000, 2, '/img/products/w01.jpg', 1, 3, false, false, '14–24 cm diameter', 1.5],
  ['Lidded Acacia Bread Bowl', 'u-ibrahim', 852, 2, '/img/products/w02.jpg', 2, 2, false, false, '28 × 14 cm', 1.3],
  ['Scalloped Stacking Bowls, Set of 4', 'u-salwa', 1087, 2, '/img/products/w03.jpg', 3, 5, false, false, '12–20 cm diameter', 1.4],
  ['Carved Salad Bowl & Chopsticks', 'u-salwa', 661, 2, '/img/products/w04.jpg', 4, 9, false, false, '26 × 10 cm', 0.9],
  ['Olive Wood Cup & Saucer', 'u-amr', 382, 2, '/img/products/w05.jpg', 5, 8, false, false, 'Cup 8 × 7 cm', 0.3],
  ['Teak Coffee Cup & Saucer', 'u-ibrahim', 391, 2, '/img/products/w06.jpg', 6, 7, false, false, 'Cup 8 × 7 cm', 0.3],
  ['Hand-Carved Wooden Mugs, Set of 3', 'u-salwa', 774, 2, '/img/products/w07.jpg', 7, 9, false, false, '9 × 10 cm each', 0.8],
  ['Textured Wooden Mug', 'u-amr', 345, 2, '/img/products/w08.jpg', 8, 9, false, false, '9 × 10 cm', 0.3],
  ['Oval Serving Trays, Set of 2', 'u-ibrahim', 730, 2, '/img/products/w09.jpg', 9, 7, false, false, '40 × 26 cm', 1.6],
  ['Round Nesting Trays, Set of 3', 'u-ibrahim', 1174, 2, '/img/products/w10.jpg', 10, 6, false, false, '30–42 cm diameter', 2.2],
  ['Walnut Tray with Brass Handles', 'u-ibrahim', 956, 2, '/img/products/w11.jpg', 11, 5, false, false, '45 × 30 cm', 1.8],
  ['Divided Mezze Platter', 'u-salwa', 1261, 2, '/img/products/w12.jpg', 12, 4, false, false, '42 × 28 cm', 1.7],
  ['Leaf Serving Board', 'u-salwa', 600, 2, '/img/products/w13.jpg', 13, 5, false, false, '38 × 18 cm', 0.9],
  ['Flower Snack Bowl Set', 'u-amr', 954, 2, '/img/products/w14.jpg', 14, 3, false, false, '30 cm diameter', 1.1],
  ['Carved Dark Wood Bowls, Pair', 'u-ibrahim', 817, 2, '/img/products/w15.jpg', 15, 6, false, false, '18 cm diameter each', 1.0],
  ['Turned Teak Vases, Set of 3', 'u-ibrahim', 1522, 2, '/img/products/w16.jpg', 16, 9, false, false, '18–30 cm tall', 2.1],
  ['Turned Mango Wood Vases, Pair', 'u-salwa', 1026, 2, '/img/products/w17.jpg', 17, 7, false, false, '20–26 cm tall', 1.6],
  ['Rosewood Vase Collection, Set of 4', 'u-ibrahim', 1826, 2, '/img/products/w18.jpg', 18, 9, false, false, '14–32 cm tall', 2.8],
  ['Walnut & Ash Cutting Boards, Pair', 'u-salwa', 756, 2, '/img/products/w19.jpg', 19, 6, false, false, '36 × 22 cm', 1.9],
  ['Heart Cutting Board', 'u-salwa', 487, 2, '/img/products/w20.jpg', 20, 3, false, false, '30 × 24 cm', 0.8],
  ['Wooden Toy Train', 'u-amr', 564, 2, '/img/products/w21.jpg', 21, 3, false, false, '42 × 8 cm', 0.7],
  ['Farm Animal Puzzle Blocks', 'u-amr', 436, 2, '/img/products/w22.jpg', 22, 8, false, false, '24 × 18 cm', 0.6],
  ['Dinosaur Shape Puzzle', 'u-amr', 318, 2, '/img/products/w23.jpg', 23, 4, false, false, '22 × 16 cm', 0.4],
  ['Baby Teething Rattles, Set of 3', 'u-salwa', 339, 2, '/img/products/w24.jpg', 24, 7, false, false, '10 cm each', 0.2],
  ['Hammered Disc Cuff', 'u-dina', 565, 3, '/img/products/a01.jpg', 1, 4, false, false, '6 cm inner diameter', 0.05],
  ['Knot Cuff Bracelet', 'u-dina', 452, 3, '/img/products/a02.jpg', 2, 9, false, false, '6 cm inner diameter', 0.04],
  ['Pearl & Gold Link Bracelet', 'u-mona', 678, 3, '/img/products/a03.jpg', 3, 8, false, false, '18 cm length', 0.03],
  ['Wave Cuff Bracelet', 'u-dina', 513, 3, '/img/products/a04.jpg', 4, 2, false, false, '6 cm inner diameter', 0.04],
  ['Double Hoop Drop Earrings', 'u-amr', 409, 3, '/img/products/a05.jpg', 5, 3, false, false, '4.5 cm drop', 0.02],
  ['Baroque Pearl Drop Earrings', 'u-mona', 600, 3, '/img/products/a06.jpg', 6, 7, false, false, '3.5 cm drop', 0.02],
  ['Twisted Gold Hoops', 'u-dina', 365, 3, '/img/products/a07.jpg', 7, 0, false, false, '3 cm diameter', 0.02],
  ['Labradorite Drop Earrings', 'u-dina', 487, 3, '/img/products/a08.jpg', 8, 7, false, false, '4 cm drop', 0.02],
  ['Mother-of-Pearl Bar Earrings', 'u-mona', 417, 3, '/img/products/a09.jpg', 9, 9, false, false, '3 cm drop', 0.02],
  ['Molten Gold Studs', 'u-amr', 354, 3, '/img/products/a10.jpg', 10, 9, false, false, '1 cm', 0.01],
  ['Shell Medallion Necklace', 'u-mona', 626, 3, '/img/products/a11.jpg', 11, 3, false, false, '45 cm chain', 0.04],
  ['Pavé Link Pendant Necklace', 'u-dina', 739, 3, '/img/products/a12.jpg', 12, 3, false, false, '45 cm chain', 0.04],
  ['Clover Pendant Necklace', 'u-amr', 491, 3, '/img/products/a13.jpg', 13, 6, false, false, '42 cm chain', 0.03],
  ['Pearl Drop Necklace', 'u-mona', 530, 3, '/img/products/a14.jpg', 14, 9, false, false, '42 cm chain', 0.03],
  ['Double Rice-Pearl Necklace', 'u-mona', 713, 3, '/img/products/a15.jpg', 15, 3, false, false, '40–45 cm', 0.05],
  ['Sunburst Coin Necklace', 'u-dina', 591, 3, '/img/products/a16.jpg', 16, 2, false, false, '45 cm chain', 0.04],
  ['Layered Fine Chain Necklace', 'u-amr', 536, 3, '/img/products/a17.jpg', 17, 6, false, false, '40–50 cm', 0.04],
  ['Rice-Pearl Lariat', 'u-mona', 661, 3, '/img/products/a18.jpg', 18, 9, false, false, '60 cm', 0.04],
  ['Coiled Gold Ring', 'u-dina', 296, 3, '/img/products/a19.jpg', 19, 6, false, false, 'Adjustable', 0.01],
  ['Stacking Ring Set', 'u-dina', 400, 3, '/img/products/a20.jpg', 20, 8, false, false, 'Sizes 6–8', 0.02],
  ['Twisted Band Rings, Pair', 'u-amr', 345, 3, '/img/products/a21.jpg', 21, 7, false, false, 'Adjustable', 0.01],
  ['Everyday Gold Set', 'u-dina', 1435, 3, '/img/products/a22.jpg', 22, 2, false, false, 'Necklace 45 cm', 0.08],
  ['Pearl & Chain Gift Set', 'u-mona', 1261, 3, '/img/products/a23.jpg', 23, 9, false, false, 'Necklace 42 cm', 0.07],
  ['Layered Necklace Trio', 'u-dina', 852, 3, '/img/products/a24.jpg', 24, 7, false, false, '40–50 cm', 0.06],
  ['Medallion Wool Rug, 160 × 230 cm', 'u-ragab', 5913, 4, '/img/products/t01.jpg', 1, 4, false, false, '160 × 230 cm', 9.5],
  ['Ruby Bokhara Rug, 120 × 180 cm', 'u-ragab', 4261, 4, '/img/products/t02.jpg', 2, 3, false, false, '120 × 180 cm', 6.0],
  ['Sinai Diamond Runner, 80 × 250 cm', 'u-nawal', 3130, 4, '/img/products/t03.jpg', 3, 9, false, true, '80 × 250 cm', 4.4],
  ['Ivory Kilim, 120 × 170 cm', 'u-fatma', 3391, 4, '/img/products/t04.jpg', 4, 2, false, false, '120 × 170 cm', 4.0],
  ['Gray Kerdasa Kilim', 'u-ragab', 2783, 4, '/img/products/t05.jpg', 5, 5, false, false, '120 × 180 cm', 4.2],
  ['Red Prayer Rugs, Pair', 'u-ragab', 2435, 4, '/img/products/t06.jpg', 6, 6, false, false, '70 × 110 cm each', 3.0],
  ['Sunset Kilim, 160 × 230 cm', 'u-fatma', 4696, 4, '/img/products/t07.jpg', 7, 4, false, false, '160 × 230 cm', 7.1],
  ['Olive & Saffron Kilim', 'u-fatma', 5130, 4, '/img/products/t08.jpg', 8, 5, false, false, '160 × 230 cm', 7.3],
  ['Navy Medallion Rug', 'u-ragab', 6261, 4, '/img/products/t09.jpg', 9, 8, false, false, '170 × 240 cm', 10.2],
  ['Ivory Floral Rug', 'u-ragab', 5652, 4, '/img/products/t10.jpg', 10, 8, false, false, '160 × 230 cm', 9.4],
  ['Burgundy Garden Rug', 'u-ragab', 6000, 4, '/img/products/t11.jpg', 11, 9, false, false, '170 × 240 cm', 10.0],
  ['Woven Table Runner', 'u-nawal', 565, 4, '/img/products/t12.jpg', 12, 3, false, true, '35 × 160 cm', 0.6],
  ['Desert Runners, Set of 3', 'u-fatma', 1261, 4, '/img/products/t13.jpg', 13, 4, false, false, '35 × 150 cm each', 1.5],
  ['Turquoise Wall Kilim', 'u-nawal', 2261, 4, '/img/products/t14.jpg', 14, 9, false, true, '90 × 140 cm', 2.4],
  ['Striped Bedouin Blanket', 'u-nawal', 1609, 4, '/img/products/t15.jpg', 15, 8, false, true, '140 × 200 cm', 2.2],
  ['Kilim Throw', 'u-fatma', 1130, 4, '/img/products/t16.jpg', 16, 6, false, false, '130 × 170 cm', 1.6],
  ['Kilim Cushion Covers, Pair', 'u-nawal', 678, 4, '/img/products/t17.jpg', 17, 4, false, true, '45 × 45 cm each', 0.5],
  ['Embroidered Diamond Cushion Cover', 'u-nawal', 365, 4, '/img/products/t18.jpg', 18, 8, false, true, '45 × 45 cm', 0.3],
  ['Sinai Embroidered Cushions, Set of 3', 'u-nawal', 1000, 4, '/img/products/t19.jpg', 19, 6, false, true, '45 × 45 cm each', 0.9],
  ['Blue Vine Lumbar Cushion', 'u-fatma', 400, 4, '/img/products/t20.jpg', 20, 8, false, false, '30 × 50 cm', 0.3],
  ['Kilim Wall Hanging', 'u-fatma', 1913, 4, '/img/products/t21.jpg', 21, 7, false, false, '80 × 120 cm', 1.8],
  ['Long Bolster Cushion', 'u-nawal', 469, 4, '/img/products/t22.jpg', 22, 8, false, true, '20 × 90 cm', 0.6],
  ['Living Room Cushion Set of 6', 'u-nawal', 2043, 4, '/img/products/t23.jpg', 23, 5, false, true, '45 × 45 cm each', 1.8],
  ['Saffron Cushion Trio', 'u-fatma', 1043, 4, '/img/products/t24.jpg', 24, 4, false, false, '45 × 45 cm each', 0.9],
];

const products = ROWS.map(([name, makerId, makerPrice, categoryId, image, rank, stock, inExhibition, hasStory, dimensions, weight]) => ({
  id: slug(name),
  maker_id: makerId,
  category_id: categoryId,
  name,
  description: DESCRIPTIONS[categoryId],
  materials: MATERIALS[categoryId],
  dimensions,
  weight_kg: weight,
  stock_quantity: stock,
  status: 'published',
  maker_price: makerPrice,
  ar_enabled: false,
  ar_model_url: null,
  in_exhibition: inExhibition,
  has_maker_story: hasStory,
  created_at: hoursAgo(rank + 1),
  media: [{ url: image, media_type: 'image', alt_text: name, sort_order: 0 }],
}));

// The featured product of the design (several photos and a video).
products.unshift({
  id: 'qena-clay-water-jug',
  maker_id: 'u-om-mohamed',
  category_id: 1,
  name: 'Qena Clay Water Jug',
  description: 'Hand-thrown from Qena clay and fired in a traditional kiln, then finished with a natural ash glaze. A classic Upper Egyptian shape that keeps water naturally cool.',
  materials: 'Qena clay, natural ash glaze',
  dimensions: '24 × 30 cm',
  weight_kg: 1.8,
  stock_quantity: 4,
  status: 'published',
  maker_price: 1100,
  ar_enabled: false,   // as in the Final Design (p. 15): no AR button for this piece
  ar_model_url: null,
  in_exhibition: true,
  has_maker_story: true,
  created_at: hoursAgo(1),
  media: [
    { url: '/img/products/prod_main.jpg', media_type: 'image', alt_text: 'Qena Clay Water Jug, front view', sort_order: 0 },
    { url: '/img/products/prod_t2.jpg', media_type: 'image', alt_text: 'Qena Clay Water Jug, side view', sort_order: 1 },
    { url: '/img/products/prod_t3.jpg', media_type: 'image', alt_text: 'Qena Clay Water Jug, glaze detail', sort_order: 2 },
    { url: '/img/products/prod_t4.jpg', media_type: 'image', alt_text: 'Qena Clay Water Jug in a living room', sort_order: 3 },
    { url: '/media/qena-clay-water-jug.mp4', media_type: 'video', alt_text: 'Video of the Qena Clay Water Jug being shaped', sort_order: 4 },
  ],
});

// Two more pieces with AR preview (a 3D model is attached, so BR-09 allows it).
['black-qena-vessel', 'basalt-bowl-collection'].forEach((id) => {
  const p = products.find((x) => x.id === id);
  p.ar_enabled = true;
  p.ar_model_url = '/models/' + id + '.glb';
});

// Pieces that are not published never appear in the shop (they show the status filter works).
products.push({
  id: 'carved-olive-spoon-set', maker_id: 'u-salwa', category_id: 2, name: 'Carved Olive Spoon Set',
  description: DESCRIPTIONS[2], materials: MATERIALS[2], dimensions: '20 cm each', weight_kg: 0.2,
  stock_quantity: 6, status: 'draft', maker_price: 290, ar_enabled: false, ar_model_url: null,
  in_exhibition: false, has_maker_story: false, created_at: hoursAgo(0.5),
  media: [{ url: '/img/products/add1.jpg', media_type: 'image', alt_text: 'Carved Olive Spoon Set', sort_order: 0 }],
});
products.push({
  id: 'old-kilim-sample', maker_id: 'u-fatma', category_id: 4, name: 'Old Kilim Sample',
  description: DESCRIPTIONS[4], materials: MATERIALS[4], dimensions: '40 × 60 cm', weight_kg: 0.4,
  stock_quantity: 1, status: 'archived', maker_price: 350, ar_enabled: false, ar_model_url: null,
  in_exhibition: false, has_maker_story: false, created_at: hoursAgo(900),
  media: [{ url: '/img/products/add2.jpg', media_type: 'image', alt_text: 'Old Kilim Sample', sort_order: 0 }],
});

module.exports = products;
