// MOCK DATA — table: categories (D3, reference data loaded at setup).
// Replace with: SELECT * FROM categories ORDER BY sort_order
module.exports = [
  { id: 1, name: 'Pottery', slug: 'pottery', description: 'Clay jugs, bowls and vessels shaped by hand.', image_url: '/img/site/cat_pottery.jpg', sort_order: 1 },
  { id: 2, name: 'Woodwork', slug: 'woodwork', description: 'Carved, turned and inlaid wood.', image_url: '/img/site/cat_wood.jpg', sort_order: 2 },
  { id: 3, name: 'Handmade Accessories', slug: 'accessories', description: 'Bracelets, earrings, necklaces and rings.', image_url: '/img/site/cat_acc.jpg', sort_order: 3 },
  { id: 4, name: 'Textiles', slug: 'textiles', description: 'Carpets, kilims and embroidery.', image_url: '/img/site/cat_tex.jpg', sort_order: 4 },
];
