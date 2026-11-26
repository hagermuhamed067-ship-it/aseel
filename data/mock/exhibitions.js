// MOCK DATA — virtual exhibitions shown on the Home and Exhibition pages (UC-11).
// Only The Clay Room exists. Threads of Sinai is listed in the design as "Coming soon" (System Design §6, item 2),
// so it is kept here as a placeholder with status "coming_soon" and no link.
module.exports = [
  {
    slug: 'the-clay-room',
    name: 'The Clay Room',
    status: 'open',
    is_free: true,
    format: '360°',
    summary: 'A 360° gallery of handmade pottery. Walk between the shelves, look around and open any piece you like.',
    cover_image_url: '/img/site/exh_a.jpg',
    gallery_images: ['/img/site/exh_a.jpg', '/img/site/exh_b.jpg', '/img/site/exh_c.jpg'],
    room_url: '/exhibition/clay-room.html',
    category_id: 1,
  },
  {
    slug: 'threads-of-sinai',
    name: 'Threads of Sinai',
    status: 'coming_soon',
    is_free: true,
    format: '360°',
    summary: 'Sinai embroidery and Bedouin weaving.',
    cover_image_url: '/img/products/t14.jpg',
    gallery_images: [],
    room_url: null,
    category_id: 4,
  },
];
