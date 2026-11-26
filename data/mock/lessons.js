// MOCK DATA — tables: incubator_lessons, lesson_progress (D11).
// Enums: LessonTopic quality | pricing | marketing; LessonType video | article; LessonStatus draft | published.
// The video lessons point to a short demo clip until the real lesson videos are uploaded.
const DEMO_VIDEO = '/media/qena-clay-water-jug.mp4';
module.exports = {
  lessons: [
    { id: 'l-1', title: 'Pricing your work fairly', summary: 'Count materials, hours and packaging, then add a margin you can live on.', topic: 'pricing', lesson_type: 'video', video_url: DEMO_VIDEO, content: null, duration_minutes: 12, cover_image_url: '/img/site/inc_feat.jpg', is_featured: true, status: 'published', published: { days: 40 } },
    { id: 'l-2', title: 'Photographing a piece with your phone', summary: 'Daylight, a plain background and three angles sell more than any filter.', topic: 'marketing', lesson_type: 'video', video_url: DEMO_VIDEO, content: null, duration_minutes: 9, cover_image_url: '/img/site/inc1.jpg', is_featured: false, status: 'published', published: { days: 35 } },
    { id: 'l-3', title: 'Packing pottery so it arrives whole', summary: 'Double boxing, corners and the shake test.', topic: 'quality', lesson_type: 'article', video_url: null,
      content: 'Wrap each piece in two layers of bubble wrap and fill the inside of jugs and vases with paper. Use a box at least 5 cm larger than the piece on every side, then put that box inside a second box with filling between them. Before you close the outer box, shake it gently: if you hear or feel movement, add more filling. Write "Fragile — handmade pottery" on two sides.',
      duration_minutes: 6, cover_image_url: '/img/site/inc2.jpg', is_featured: false, status: 'published', published: { days: 30 } },
    { id: 'l-4', title: 'Telling your story', summary: 'Buyers remember the hands behind a piece. Write your story in five sentences.', topic: 'marketing', lesson_type: 'article', video_url: null,
      content: 'Start with where you work and who taught you. Say what makes your craft special to your town or family. Describe one moment you are proud of. Explain how a buyer helps you or your family. End with what you hope to make next. Keep it short, true and in your own words.',
      duration_minutes: 5, cover_image_url: '/img/site/inc3.jpg', is_featured: false, status: 'published', published: { days: 25 } },
    { id: 'l-5', title: 'Checking quality before you ship', summary: 'A five-point check: cracks, glaze, finish, measurements and the photos.', topic: 'quality', lesson_type: 'video', video_url: DEMO_VIDEO, content: null, duration_minutes: 8, cover_image_url: '/img/products/p09.jpg', is_featured: false, status: 'published', published: { days: 18 } },
    { id: 'l-6', title: 'When to raise your price', summary: 'Signs that your piece is underpriced, and how to change the price without losing buyers.', topic: 'pricing', lesson_type: 'article', video_url: null,
      content: 'If a piece sells out within a week several times, or buyers often order more than one, your price is probably too low. Raise it by 10% at a time and watch sales for a month. Remember that Aseel adds its service fee on top of your price, so you always receive the full price you set.',
      duration_minutes: 4, cover_image_url: '/img/products/w11.jpg', is_featured: false, status: 'published', published: { days: 10 } },
    { id: 'l-7', title: 'Selling to tourists', summary: 'Sizes that fit in a suitcase and a story card in English.', topic: 'marketing', lesson_type: 'article', video_url: null, content: 'Draft lesson — content in progress.', duration_minutes: 6, cover_image_url: '/img/products/t19.jpg', is_featured: false, status: 'draft', published: null },
  ],
  // [user_id, lesson_id, progress_pct, completed days ago or null]
  progress: [
    ['u-om-mohamed', 'l-1', 60, null],
    ['u-om-mohamed', 'l-3', 100, 12],
    ['u-om-mohamed', 'l-4', 100, 20],
    ['u-youssef', 'l-1', 100, 15],
  ],
};
