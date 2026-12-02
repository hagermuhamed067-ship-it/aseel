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

  // Home, after the hero (Final Design p. 6).
  mission: {
    eyebrow: 'About the platform',
    title: 'A marketplace with a mission.',
    text: 'Our vision is a fair market for heritage craft: we give makers a digital storefront, fair pricing tools, micro-funding and learning — and give buyers the story behind every piece.',
    groups: [
      { title: 'Artisans', text: 'Master craftspeople reach buyers directly and keep their craft alive.', image: '/img/products/p01.jpg' },
      { title: 'Productive families', text: 'Home-based makers turn skills passed down at home into a steady income.', image: '/img/products/t19.jpg' },
      { title: 'People of determination', text: 'An accessible platform built so every maker can sell — by touch, text or voice.', image: '/img/products/w07.jpg' },
    ],
  },

  // Home, before the maker stories (Final Design p. 6).
  story: {
    eyebrow: 'The story of Aseel',
    title: 'Objects with a soul.',
    text: 'Aseel means “authentic”. The project began with a simple idea: the people who keep heritage crafts alive deserve a fair, accessible place to sell them — and buyers deserve to know who made what they bring home.',
    image: '/img/site/horse.jpg',
    words: ['Hands', 'Heritage', 'Family', 'Future'],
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
    email: 'hagermuhamed067@gmail.com',
    phone: '+20 110 966 7311',
    address: 'Fustat Traditional Crafts Center, Old Cairo, Egypt',
    replyTime: 'We usually reply within two working days.',
  },

  // Payment methods as shown on the cart and checkout (Final Design pp. 19–23). Card details are entered on Paymob's page.
  payments: {
    cartLine: 'Pay by card (Visa, Mastercard, Meeza), mobile wallet, Fawry or cash on delivery',
    secureLine: 'Online payments are processed securely by Paymob and Fawry.',
    methods: {
      card: { title: 'Card', hint: 'Visa · Mastercard · Meeza', note: 'After you place the order, you continue to the secure card payment page to enter your card details. Your card is processed by Paymob. Aseel never sees or stores your card number.' },
      mobile_wallet: { title: 'Mobile wallet', hint: 'Vodafone Cash, Orange, Etisalat, WE', note: 'You will receive a payment request on your phone to confirm with your wallet PIN.' },
      fawry: { title: 'Fawry', hint: 'Pay cash at any Fawry outlet', note: 'Pay the total at any Fawry outlet or in the Fawry app. No card details are needed.' },
      cod: { title: 'Cash on delivery', hint: 'Pay the courier when the parcel arrives', note: 'The maker ships your order right away. Pay the total in cash to the courier when the parcel arrives, and please have the exact amount ready. You can open the parcel and check the piece before you pay.', oneMaker: 'Only when all pieces come from one maker' },
    },
    cardBrands: 'Visa, Mastercard or Meeza',
  },

  // Accessibility settings page (Final Design p. 8): the piece shown in the live preview.
  accessibility: { previewProductId: 'sand-dune-vase' },

  // Product page (Final Design p. 15): "4 in stock · ships in 2–3 days".
  product: { shipsIn: '2–3 days' },

  // Demo-mode flags (System Design §6, item 4): emails and payments are simulated.
  demo: { showResetCodeOnScreen: true },
};
