// Vendor (Artisan) Portal — UC-18 .. UC-31, UC-57. AD-2, AD-4, AD-5, SD-2, SD-4, SD-5.
const router = require('express').Router();
const store = require('../data/store');
const orders = require('../data/orders');
const funding = require('../data/funding');
const lessons = require('../data/lessons');
const rules = require('../lib/order-rules');
const { setFlash } = require('../middleware/locals');
const { requirePortal } = require('../middleware/auth');
const { uploader, handleUpload, publicUrl, kindOf } = require('../lib/uploads');
const { feeRateFor, suggestFairPrice } = require('../lib/pricing');

const PORTAL = { layout: 'layouts/portal' };
router.use('/artisan', requirePortal('maker'));

const monthStart = () => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; };

// ---------- dashboard (UC-18) ----------
router.get('/artisan', (req, res) => {
  const parcels = orders.makerParcels(req.user.id);
  const start = monthStart();
  const live = parcels.filter((p) => p.status !== 'cancelled' && p.order_status === 'paid');
  const payouts = orders.listPayouts(req.user.id);
  res.render('pages/artisan-dashboard', Object.assign({}, PORTAL, {
    title: 'Dashboard',
    stats: {
      sales_month: live.filter((p) => new Date(p.placed_at) >= start).reduce((s, p) => s + p.buyer_total, 0),
      maker_month: live.filter((p) => new Date(p.placed_at) >= start).reduce((s, p) => s + p.maker_total, 0),
      pieces_month: live.filter((p) => new Date(p.placed_at) >= start).reduce((s, p) => s + p.items.reduce((t, i) => t + i.quantity, 0), 0),
      earnings_month: payouts.filter((m) => new Date(m.created_at) >= start).reduce((s, m) => s + m.net_amount, 0),
      deducted_month: payouts.filter((m) => new Date(m.created_at) >= start).reduce((s, m) => s + m.installment_deduction, 0),
      to_ship: parcels.filter((p) => p.can_ship).length,
      awaiting_payment: parcels.filter((p) => p.awaiting_payment && p.status !== 'cancelled').length,
      next_payout: payouts.filter((m) => !m.paid_at && m.eligible).reduce((s, m) => s + m.net_amount, 0),
    },
    nextSunday: rules.nextSunday(),
    latest: parcels.slice(0, 6),
    products: store.listMakerProducts(req.user.id),
    feeRate: feeRateFor(req.user.maker_type),
    openFunding: funding.openRequest(req.user.id),
    learning: lessons.makerProgressSummary(req.user.id),
  }));
});

// ---------- my products (UC-24) ----------
router.get('/artisan/products', (req, res) => {
  const status = ['draft', 'published', 'archived'].includes(req.query.status) ? req.query.status : '';
  const all = store.listMakerProducts(req.user.id);
  res.render('pages/my-products', Object.assign({}, PORTAL, {
    title: 'My products', status, products: status ? all.filter((p) => p.status === status) : all,
    counts: { all: all.length, draft: all.filter((p) => p.status === 'draft').length, published: all.filter((p) => p.status === 'published').length, archived: all.filter((p) => p.status === 'archived').length },
  }));
});

router.post('/artisan/products/:id/status', (req, res) => {
  const p = store.getMakerProduct(req.user.id, req.params.id);
  const to = req.body.status;
  if (!p || !['draft', 'published', 'archived'].includes(to)) { setFlash(req, 'error', 'This product could not be changed.'); return res.redirect('/artisan/products'); }
  if (to === 'published' && !p.media.some((m) => m.media_type === 'image')) { setFlash(req, 'error', 'Add at least one photo before publishing “' + p.name + '”.'); return res.redirect('/artisan/products/' + p.id + '/edit'); }
  store.setProductStatus(p.id, to, req.user.id);
  setFlash(req, 'success', '“' + p.name + '” is now ' + (to === 'published' ? 'live in the shop' : to === 'archived' ? 'archived and hidden from the shop' : 'a draft') + '.');
  return res.redirect(req.get('Referer') && req.get('Referer').includes('/edit') ? '/artisan/products/' + p.id + '/edit' : '/artisan/products');
});

// ---------- add / edit product (UC-19 .. UC-23, AD-2, SD-2) ----------
const productUpload = handleUpload(uploader('products', { photos: ['image'], videos: ['video'] }, { maxSizeMb: 40, maxFiles: 8 }));

function productForm(p, profile) {
  return {
    name: p ? p.name : '', category_id: p ? String(p.category_id) : '', stock_quantity: p ? String(p.stock_quantity) : '1',
    description: p ? p.description || '' : '', materials: p ? p.materials || '' : '', dimensions: p ? p.dimensions || '' : '', weight_kg: p && p.weight_kg ? String(p.weight_kg) : '',
    maker_price: p ? String(p.maker_price) : '',
    pricing_materials: p && p.pricing_materials != null ? String(p.pricing_materials) : '', pricing_hours: p && p.pricing_hours != null ? String(p.pricing_hours) : '',
    pricing_hour_rate: p && p.pricing_hour_rate != null ? String(p.pricing_hour_rate) : '', pricing_packaging: p && p.pricing_packaging != null ? String(p.pricing_packaging) : '',
    pricing_margin: p && p.pricing_margin != null ? String(Math.round(p.pricing_margin * 100)) : '',
    ar_enabled: p ? !!p.ar_enabled : false, ar_model_url: p ? p.ar_model_url || '' : '', in_exhibition: p ? !!p.in_exhibition : false,
    has_maker_story: p ? !!p.has_maker_story : false, story: profile.story || '',
  };
}

function productView(req, res, { product, form, errors, status }) {
  const profile = store.getMakerProfile(req.user.id);
  return res.status(status || 200).render('pages/add-product', Object.assign({}, PORTAL, {
    title: product ? 'Edit ' + product.name : 'Add product', product, form: form || productForm(product, profile), errors: errors || {},
    categories: store.listCategories(), feeRate: feeRateFor(profile.maker_type), profile,
  }));
}

router.get('/artisan/products/new', (req, res) => productView(req, res, {}));
router.get('/artisan/products/:id/edit', (req, res, next) => {
  const product = store.getMakerProduct(req.user.id, req.params.id);
  if (!product) return next();
  return productView(req, res, { product });
});

const num = (v) => (String(v || '').trim() === '' ? null : Number(v));

function saveProductHandler(req, res, next) {
  const existing = req.params.id ? store.getMakerProduct(req.user.id, req.params.id) : null;
  if (req.params.id && !existing) return next();
  const b = req.body;
  const form = {
    name: String(b.name || '').trim(), category_id: String(b.category_id || ''), stock_quantity: String(b.stock_quantity || '').trim(),
    description: String(b.description || '').trim(), materials: String(b.materials || '').trim(), dimensions: String(b.dimensions || '').trim(), weight_kg: String(b.weight_kg || '').trim(),
    maker_price: String(b.maker_price || '').trim(),
    pricing_materials: String(b.pricing_materials || '').trim(), pricing_hours: String(b.pricing_hours || '').trim(), pricing_hour_rate: String(b.pricing_hour_rate || '').trim(),
    pricing_packaging: String(b.pricing_packaging || '').trim(), pricing_margin: String(b.pricing_margin || '').trim(),
    ar_enabled: b.ar_enabled === '1', ar_model_url: String(b.ar_model_url || '').trim(), in_exhibition: b.in_exhibition === '1',
    has_maker_story: b.has_maker_story === '1', story: String(b.story || '').trim(),
  };
  const action = b.action === 'publish' ? 'published' : 'draft';
  const files = req.files || {};
  const newMedia = [].concat(files.photos || [], files.videos || []).map((f) => ({ url: publicUrl('products', f), media_type: kindOf(f) === 'video' ? 'video' : 'image' }));

  // SD-2 validation: name, category, price > 0, stock ≥ 0. BR-09: AR only with a 3D model.
  const errors = {};
  if (form.name.length < 3) errors.name = 'Enter the name of the piece (at least 3 characters).';
  if (!store.categoryById(parseInt(form.category_id, 10))) errors.category_id = 'Choose a category.';
  const stock = parseInt(form.stock_quantity, 10);
  if (!(stock >= 0) || String(stock) !== form.stock_quantity) errors.stock_quantity = 'Enter how many you have (0 or more).';
  const price = Number(form.maker_price);
  if (!(price > 0) || !Number.isInteger(price)) errors.maker_price = 'Enter your price in whole pounds, above 0.';
  if (form.weight_kg && !(Number(form.weight_kg) > 0)) errors.weight_kg = 'Enter the weight in kg, or leave it empty.';
  if (form.pricing_margin && !(Number(form.pricing_margin) >= 0 && Number(form.pricing_margin) < 100)) errors.pricing_margin = 'The margin is a percent from 0 to 99.';
  if (form.ar_enabled && !/^(https:\/\/|\/)[^\s]+\.(glb|gltf)(\?[^\s]*)?$/i.test(form.ar_model_url)) errors.ar_model_url = 'AR needs a 3D model: add the link to a .glb or .gltf file.';
  if (form.has_maker_story && form.story.length < 20) errors.story = 'Write your story (at least 20 characters) to show it with this piece.';
  const hasImage = (existing ? existing.media : []).some((m) => m.media_type === 'image') || newMedia.some((m) => m.media_type === 'image');
  if (action === 'published' && !hasImage) errors.photos = 'Add at least one photo before publishing. You can also save it as a draft.';
  (req.uploadErrors || []).forEach((e) => { errors.photos = (errors.photos ? errors.photos + ' ' : '') + e; });
  if (Object.keys(errors).length) return productView(req, res, { product: existing, form, errors, status: 422 });

  if (form.has_maker_story) store.getMakerProfile(req.user.id).story = form.story;
  const saved = store.saveProduct(req.user.id, existing ? existing.id : null, {
    name: form.name, category_id: parseInt(form.category_id, 10), stock_quantity: stock,
    description: form.description || null, materials: form.materials || null, dimensions: form.dimensions || null, weight_kg: num(form.weight_kg),
    maker_price: price, status: action,
    pricing_materials: num(form.pricing_materials), pricing_hours: num(form.pricing_hours), pricing_hour_rate: num(form.pricing_hour_rate),
    pricing_packaging: num(form.pricing_packaging), pricing_margin: form.pricing_margin ? Number(form.pricing_margin) / 100 : null,
    ar_enabled: form.ar_enabled, ar_model_url: form.ar_enabled ? form.ar_model_url : (form.ar_model_url || null),
    in_exhibition: form.in_exhibition, has_maker_story: form.has_maker_story,
  }, newMedia);
  // SD-2 messages.
  setFlash(req, 'success', action === 'published' ? 'Your product is now live. Buyers pay ' + 'EGP ' + saved.buyer_price.toLocaleString('en-US') + ' and you receive your full EGP ' + saved.maker_price.toLocaleString('en-US') + '.' : 'Draft saved.');
  return res.redirect('/artisan/products/' + saved.id + '/edit');
}

router.post('/artisan/products', productUpload, saveProductHandler);
router.post('/artisan/products/:id', productUpload, saveProductHandler);

router.post('/artisan/products/:id/media/remove', (req, res) => {
  store.removeProductMedia(req.user.id, req.params.id, String(req.body.url || ''));
  setFlash(req, 'success', 'The file was removed from this product.');
  res.redirect('/artisan/products/' + req.params.id + '/edit');
});

// AI pricing assistant as a JSON endpoint as well (the page calculates live in the browser with the same formula).
router.post('/artisan/pricing-assistant', (req, res) => {
  const r = suggestFairPrice({ materials: req.body.materials, hours: req.body.hours, hourRate: req.body.hour_rate, packaging: req.body.packaging, margin: Number(req.body.margin) / 100 });
  res.json(r || { error: 'Enter your costs and a margin below 100%.' });
});

// ---------- orders (UC-25, AD-4) ----------
const ORDER_TABS = [['to_ship', 'To ship'], ['awaiting', 'Awaiting payment'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['all', 'All']];
router.get('/artisan/orders', (req, res) => {
  const tab = ORDER_TABS.some((t) => t[0] === req.query.tab) ? req.query.tab : 'to_ship';
  const all = orders.makerParcels(req.user.id);
  const filters = {
    to_ship: (p) => p.can_ship, awaiting: (p) => p.awaiting_payment && p.status !== 'cancelled', shipped: (p) => p.status === 'shipped',
    delivered: (p) => p.status === 'delivered', all: () => true,
  };
  res.render('pages/artisan-orders', Object.assign({}, PORTAL, {
    title: 'Orders', tab, tabs: ORDER_TABS.map(([k, t]) => ({ key: k, label: t, n: all.filter(filters[k]).length })), parcels: all.filter(filters[tab]),
  }));
});

router.post('/artisan/orders/:id/preparing', (req, res) => {
  const ok = orders.markPreparing(req.user.id, req.params.id);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Marked as preparing. The buyer can see it.' : 'This parcel cannot be marked as preparing (it must be paid and new).');
  res.redirect('/artisan/orders?tab=to_ship');
});

router.post('/artisan/orders/:id/shipped', (req, res) => {
  const courier = String(req.body.courier || '').trim();
  const tracking = String(req.body.tracking_number || '').trim();
  if (courier.length < 2 || tracking.length < 4) { setFlash(req, 'error', 'Enter the courier and the tracking number to mark the parcel as shipped.'); return res.redirect('/artisan/orders?tab=to_ship#p-' + req.params.id); }
  const ok = orders.markShipped(req.user.id, req.params.id, courier, tracking);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Marked as shipped with ' + courier + ' ' + tracking + '. The buyer can now track it.' : 'This parcel cannot be shipped yet.');
  return res.redirect('/artisan/orders?tab=' + (ok ? 'shipped' : 'to_ship'));
});

// ---------- earnings & payouts (UC-26, BR-06, BR-19) ----------
router.get('/artisan/earnings', (req, res) => {
  const payouts = orders.listPayouts(req.user.id);
  const repaying = funding.makerRequests(req.user.id).find((r) => r.status === 'repaying') || null;
  res.render('pages/earnings', Object.assign({}, PORTAL, {
    title: 'Earnings', payouts, repaying, nextSunday: rules.nextSunday(), delayDays: rules.PAYOUT_DELAY_DAYS,
    totals: {
      gross: payouts.reduce((s, m) => s + m.gross_amount, 0),
      deducted: payouts.reduce((s, m) => s + m.installment_deduction, 0),
      paid: payouts.filter((m) => m.paid_at).reduce((s, m) => s + m.net_amount, 0),
      next: payouts.filter((m) => m.eligible).reduce((s, m) => s + m.net_amount, 0),
      later: payouts.filter((m) => !m.paid_at && !m.eligible).reduce((s, m) => s + m.net_amount, 0),
      in_transit: orders.makerParcels(req.user.id).filter((p) => p.order_status === 'paid' && ['new', 'preparing', 'shipped'].includes(p.status)).reduce((s, p) => s + p.maker_total, 0),
    },
  }));
});

// ---------- micro-funding (UC-27 .. UC-30, UC-57, AD-5) ----------
const fundingUpload = handleUpload(uploader('funding', { voice_note: ['audio'], documents: ['document'] }, { maxSizeMb: 15, maxFiles: 5 }));

function fundingView(req, res, form, errors, status) {
  return res.status(status || 200).render('pages/micro-funding', Object.assign({}, PORTAL, {
    title: 'Micro-funding', open: funding.openRequest(req.user.id), history: funding.makerRequests(req.user.id).filter((r) => !r.is_open),
    form, errors, R: funding.rules, record: funding.trackRecord(req.user.id),
  }));
}
router.get('/artisan/funding', (req, res) => fundingView(req, res, { amount: '', repayment_months: '12', purpose: '', description: '', cost_breakdown: '', monthly_sales_now: '', monthly_sales_expected: '', expected_margin: '' }, {}));

router.post('/artisan/funding', fundingUpload, (req, res) => {
  const form = {};
  ['amount', 'repayment_months', 'purpose', 'description', 'cost_breakdown', 'monthly_sales_now', 'monthly_sales_expected', 'expected_margin'].forEach((k) => { form[k] = String(req.body[k] || '').trim(); });
  const errors = funding.validateRequest(req.user.id, form);
  if (req.uploadErrors) errors.files = req.uploadErrors.join(' ');
  if (Object.keys(errors).length) return fundingView(req, res, form, errors, 422);
  const files = req.files || {};
  const voice = files.voice_note && files.voice_note[0];
  const r = funding.submitRequest(req.user.id, form, {
    voiceNoteUrl: voice ? publicUrl('funding', voice) : null,
    documents: (files.documents || []).map((f) => ({ file_url: publicUrl('funding', f), file_name: f.originalname })),
  });
  setFlash(req, 'success', 'Request ' + r.request_number + ' was sent. The Aseel team checks it before funders can see it.');
  return res.redirect('/artisan/funding');
});

router.post('/artisan/funding/:id/reply', (req, res) => {
  const reply = String(req.body.reply || '').trim();
  if (reply.length < 5) { setFlash(req, 'error', 'Please write your answer to the funder.'); return res.redirect('/artisan/funding#question'); }
  const ok = funding.answerQuestion(req.user.id, req.params.id, reply);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Your answer was sent. Your request is listed for funders again.' : 'There is no question waiting for an answer.');
  return res.redirect('/artisan/funding');
});

// ---------- incubator & learning (UC-31) ----------
router.get('/artisan/learning', (req, res) => {
  const topic = lessons.TOPICS.includes(req.query.topic) ? req.query.topic : '';
  const type = lessons.TYPES.includes(req.query.type) ? req.query.type : '';
  const list = lessons.lessonsForMaker(req.user.id, { topic, type });
  const selected = req.query.lesson ? lessons.lessonsForMaker(req.user.id).find((l) => l.id === req.query.lesson) || null : null;
  res.render('pages/incubator', Object.assign({}, PORTAL, {
    title: 'Incubator & learning', lessons: list, selected, topic, type, topics: lessons.TOPICS, types: lessons.TYPES, summary: lessons.makerProgressSummary(req.user.id),
  }));
});

router.post('/artisan/learning/:id/progress', (req, res) => {
  const row = lessons.updateProgress(req.user.id, req.params.id, req.body.progress);
  if (req.accepts(['html', 'json']) === 'json') return res.json({ ok: !!row, progress: row });
  setFlash(req, row ? 'success' : 'error', row ? (row.progress_pct >= 100 ? 'Lesson completed. Well done!' : 'Progress saved.') : 'Lesson not found.');
  return res.redirect('/artisan/learning?lesson=' + req.params.id + '#lesson');
});

module.exports = router;
