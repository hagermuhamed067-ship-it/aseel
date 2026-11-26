// MOCK DATA — editable site content (texts and contact details) used by the public pages.
// Kept apart from the templates so it can later come from the Admin "Content" screen or a CMS table.
module.exports = {
  brand: { name: 'ASEEL', tagline: 'Heritage · Handmade · Human', footerLine: 'Made with soul' },

  hero: {
    eyebrow: 'Heritage crafts · Made by hand',
    title: ['Woven by hand.', 'Carried by heart.'],
    text: 'Aseel connects artisans, productive families and people of determination with buyers who value authentic, handmade heritage — so every purchase sustains a craft and a livelihood.',
    image: '/img/site/hero.jpg',
    imageAlt: 'A woman weaving a carpet by hand',
  },

  exhibitionTeaser: {
    eyebrow: 'Virtual exhibitions',
    title: 'Walk the gallery from anywhere.',
    text: 'Step inside The Clay Room, a 360° gallery of handmade pottery. Then use the AR preview to see a piece in your own home before you buy.',
  },

  storiesTeaser: { eyebrow: 'Success stories', title: 'The makers behind Aseel.' },

  // Pieces chosen by the Aseel team for the "Featured heritage pieces" section of the Home page.
  featured: {
    eyebrow: 'Featured heritage pieces',
    title: 'Chosen this season.',
    productIds: ['nile-wave-vase-pair', 'black-qena-vessel', 'carved-salad-bowl-chopsticks', 'hammered-disc-cuff'],
  },
  categoriesTeaser: { eyebrow: 'Shop by craft', title: 'Four crafts, one heritage.' },

  about: {
    eyebrow: 'About us',
    title: ['Craft is heritage.', 'Heritage is livelihood.'],
    text: 'Aseel is a social e-commerce platform for heritage handmade goods. We exist to protect traditional crafts by making them a fair, sustainable source of income for the people who make them.',
    image: '/img/site/about_hero.jpg',
    imageAlt: 'Handmade heritage pieces',
    banner: '/img/site/banner.jpg',
    goals: [
      {
        eyebrow: 'Social goals',
        title: 'Dignity through craft',
        items: [
          'Include people of determination with an accessible platform: voice commands, read aloud (text-to-speech), larger text and high contrast.',
          'Help productive families work from home and keep skills alive across generations.',
          'Tell the human story behind every piece, so buyers connect with the maker.',
        ],
      },
      {
        eyebrow: 'Economic goals',
        title: 'A fair, growing market',
        items: [
          'Direct sales to local buyers and tourists, with integrated online payment.',
          'Fair prices with an AI pricing assistant that accounts for materials and effort.',
          'Micro-funding from supporters and a business incubator to help makers grow.',
        ],
      },
    ],
  },

  contact: {
    email: 'support@aseel-crafts.com',
    phone: '+20 2 2345 6789',
    address: 'Fustat Traditional Crafts Center, Old Cairo, Egypt',
    replyTime: 'We usually reply within two working days.',
  },

  // Demo-mode flags (System Design §6, item 4): emails and payments are simulated.
  demo: { showResetLinkOnScreen: true },
};
