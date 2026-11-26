// Shop (UC-07 search), category pages (UC-08 filter & sort), product details (UC-09, UC-10, UC-51 ratings),
// favorites (UC-12) and add to cart (UC-13). Buying needs a logged-in buyer (Use Case Diagram 2).
const router = require('../lib/router')();
const store = require('../data/store');
const catalog = require('../lib/catalog');
const { setFlash } = require('../middleware/locals');
const { requireRole, safeNext } = require('../middleware/auth');

const MORE_FROM_MAKER = 4;

async function catalogLocals(req, scope) {
  const f = catalog.parseFilters(req.query);
  const result = catalog.applyCatalog(await store.listPublishedProducts(), f, scope);
  return {
    f, result,
    sorts: catalog.SORTS,
    optionFilters: catalog.OPTION_FILTERS,
    makerTypes: catalog.MAKER_TYPES,
    activeFilters: catalog.activeFilterCount(f),
    qs: (changes) => catalog.queryString(f, changes),
  };
}

router.get('/shop', async (req, res) => {
  const c = await catalogLocals(req, {});
  res.render('pages/shop', Object.assign({ title: c.f.q ? 'Search: ' + c.f.q : 'Shop', categories: await store.listCategories(), formAction: '/shop' }, c));
});

router.get('/shop/:slug', async (req, res, next) => {
  const category = await store.getCategoryBySlug(req.params.slug);
  if (!category) return next();
  const c = await catalogLocals(req, { categoryId: category.id });
  return res.render('pages/category', Object.assign({ title: category.name, category, categories: await store.listCategories(), formAction: '/shop/' + category.slug }, c));
});

router.get('/product/:id', async (req, res, next) => {
  const product = await store.getPublishedProduct(req.params.id);
  if (!product) return next();
  const isBuyer = req.user && req.user.role === 'buyer';
  return res.render('pages/product-detail', {
    title: product.name,
    product,
    shippingRates: await store.listShippingRates(),
    reviews: await store.getReviews(product.id),
    makerRating: await store.makerRating(product.maker_id),
    more: await store.moreFromMaker(product, MORE_FROM_MAKER),
    isFavorite: isBuyer ? await store.isFavorite(req.user.id, product.id) : false,
    canBuy: !req.user || isBuyer,
  });
});

const backTo = (req, fallback) => safeNext(req.get('Referer') || fallback);

router.post('/favorites/:id', requireRole('buyer'), async (req, res) => {
  const product = await store.getPublishedProduct(req.params.id);
  if (!product) { setFlash(req, 'error', 'This piece is no longer available.'); return res.redirect('/shop'); }
  const saved = await store.toggleFavorite(req.user.id, product.id);
  setFlash(req, 'success', saved ? '“' + product.name + '” was saved to your favorites.' : '“' + product.name + '” was removed from your favorites.');
  return res.redirect(backTo(req, '/product/' + product.id));
});

router.post('/cart/add', requireRole('buyer'), async (req, res) => {
  const product = await store.getPublishedProduct(String(req.body.product_id || ''));
  if (!product) { setFlash(req, 'error', 'This piece is no longer available.'); return res.redirect('/shop'); }
  if (product.stock_quantity < 1) { setFlash(req, 'error', '“' + product.name + '” is sold out for now.'); return res.redirect(backTo(req, '/product/' + product.id)); }
  const qty = Math.max(1, Math.min(product.stock_quantity, parseInt(req.body.quantity, 10) || 1));
  const inCart = await store.addToCart(req.user.id, product.id, qty);
  const capped = inCart === product.stock_quantity ? ' (that is all ' + product.stock_quantity + ' in stock)' : '';
  setFlash(req, 'success', '“' + product.name + '” was added to your cart. You now have ' + inCart + ' in your cart' + capped + '.');
  return res.redirect(backTo(req, '/product/' + product.id));
});

module.exports = router;
