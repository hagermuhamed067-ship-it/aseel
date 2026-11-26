// Public pages: Home (UC-06), virtual exhibition (UC-11), About us / Contact us (UC-49).
const router = require('../lib/router')();
const store = require('../data/store');
const { setFlash } = require('../middleware/locals');

const HOME_STORIES = 3;

router.get('/', async (req, res) => {
  const products = await store.listPublishedProducts();
  res.render('pages/home', {
    title: '',
    categories: await store.listCategories(),
    featured: await store.featuredProducts(),
    exhibitions: await store.listExhibitions(),
    arExample: products.find((p) => p.ar_available) || null,
    stories: await store.makerStories(HOME_STORIES),
  });
});

router.get('/exhibition', async (req, res) => {
  const exhibitions = await store.listExhibitions();
  const room = exhibitions.find((e) => e.status === 'open');
  res.render('pages/exhibition', {
    layout: false,
    title: room ? room.name + ' · Virtual exhibition' : 'Virtual exhibition',
    room,
    upcoming: exhibitions.filter((e) => e.status === 'coming_soon'),
    pieces: room ? await store.exhibitionPieces(room) : [],
  });
});

function aboutView(res, form, errors, status) {
  return res.status(status || 200).render('pages/about-contact', { title: 'About us', form, errors });
}

router.get('/about', (req, res) => {
  aboutView(res, { name: req.user ? req.user.full_name : '', email: req.user && req.user.email ? req.user.email : '', message: '' }, {});
});
router.get('/contact', (req, res) => res.redirect('/about#contact'));

router.post('/contact', async (req, res) => {
  const form = {
    name: String(req.body.name || '').trim().slice(0, 120),
    email: String(req.body.email || '').trim().slice(0, 200),
    message: String(req.body.message || '').trim().slice(0, 4000),
  };
  const errors = {};
  if (form.name.length < 2) errors.name = 'Please enter your name.';
  if (!store.isEmail(form.email)) errors.email = 'Please enter a valid email address.';
  if (form.message.length < 5) errors.message = 'Please write your message (at least 5 characters).';
  if (Object.keys(errors).length) return aboutView(res, form, errors, 422);
  await store.addContactMessage({ user_id: req.user ? req.user.id : null, name: form.name, email: form.email, message: form.message });
  setFlash(req, 'success', 'Thank you! Your message was sent. ' + store.site.contact.replyTime);
  return res.redirect('/about#contact');
});

module.exports = router;
