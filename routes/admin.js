// Admin Panel — UC-39 .. UC-47, UC-52, UC-53. BR-08 (approval), BR-19 (Sunday payouts), BR-21 (Aseel check). AD-1, AD-4, AD-5.
const router = require('../lib/router')();
const admin = require('../data/admin');
const orders = require('../data/orders');
const funding = require('../data/funding');
const lessons = require('../data/lessons');
const store = require('../data/store');
const rules = require('../lib/order-rules');
const { setFlash } = require('../middleware/locals');
const { requirePortal } = require('../middleware/auth');

const PORTAL = { layout: 'layouts/portal' };
router.use('/admin', requirePortal('admin'));
const back = (req, fallback) => { const r = req.get('Referer'); return r && r.includes('/admin') ? r.replace(/^https?:\/\/[^/]+/, '') : fallback; };
const payoutsWord = (n) => n + ' payout' + (n === 1 ? '' : 's');
// "Low stock" on the products page: 2 pieces or fewer left (Final Design p. 44).
const LOW_STOCK = 2;

// ---------- overview & revenue (UC-39) ----------
router.get('/admin', async (req, res) => {
  const months = await admin.orderMonths();
  const period = months.includes(req.query.period) ? req.query.period : months[0];
  res.render('pages/admin-dashboard', Object.assign({}, PORTAL, {
    title: 'Admin overview', o: await admin.overview(), p: await admin.periodFigures(period), months, period, R: funding.rules,
  }));
});

// ---------- users (UC-40) ----------
// Final Design p. 43: chips Pending approval · Artisans and families · Buyers · Funders and supporters · Everyone, plus a search.
const USER_VIEWS = { pending: { status: 'pending' }, maker: { role: 'maker' }, buyer: { role: 'buyer' }, funder: { role: 'funder' }, all: {} };
router.get('/admin/users', async (req, res) => {
  const pendingCount = (await admin.listUsers({ status: 'pending' })).length;
  const legacy = req.query.status === 'pending' ? 'pending' : USER_VIEWS[req.query.role] ? req.query.role : '';
  const show = USER_VIEWS[req.query.show] ? req.query.show : legacy || (pendingCount ? 'pending' : 'all');
  const q = String(req.query.q || '').trim().slice(0, 80);
  res.render('pages/admin-users', Object.assign({}, PORTAL, {
    title: 'Users', show, q, users: await admin.listUsers(Object.assign({ q }, USER_VIEWS[show])), pendingCount,
  }));
});

router.post('/admin/users/:id/:action', async (req, res) => {
  const r = await admin.changeUserStatus(req.user.id, req.params.id, req.params.action);
  const words = { approve: 'approved and verified', decline: 'declined', suspend: 'suspended', reactivate: 'reactivated' };
  setFlash(req, r.error ? 'error' : 'success', r.error || r.user.full_name + ' was ' + words[req.params.action] + '.');
  res.redirect(back(req, '/admin/users'));
});

// ---------- products (UC-41) ----------
router.get('/admin/products', async (req, res) => {
  // Final Design p. 44: 4 stats (also filters), craft chips, 20 products per page.
  const PER_PAGE = 20;
  const categories = await store.listCategories();
  const f = {
    status: ['draft', 'published', 'archived', 'low'].includes(req.query.status) ? req.query.status : '',
    category: categories.some((c) => String(c.id) === req.query.category) ? req.query.category : '',
  };
  const all = await admin.listAllProducts({});
  const stats = {
    published: all.filter((p) => p.status === 'published').length,
    low: all.filter((p) => p.status === 'published' && p.stock_quantity <= LOW_STOCK).length,
    draft: all.filter((p) => p.status === 'draft').length,
    archived: all.filter((p) => p.status === 'archived').length,
  };
  const list = all.filter((p) => (!f.category || String(p.category_id) === f.category)
    && (!f.status || (f.status === 'low' ? p.status === 'published' && p.stock_quantity <= LOW_STOCK : p.status === f.status)));
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
  const qs = (extra) => { const o = Object.assign({ status: f.status, category: f.category }, extra); const s = Object.keys(o).filter((k) => o[k]).map((k) => k + '=' + encodeURIComponent(o[k])).join('&'); return s ? '?' + s : ''; };
  res.render('pages/admin-products', Object.assign({}, PORTAL, {
    title: 'Products', f, stats, categories, lowStock: LOW_STOCK, qs, formAction: '/admin/products',
    products: list.slice((page - 1) * PER_PAGE, page * PER_PAGE), result: { page, pages, total: list.length, from: (page - 1) * PER_PAGE + 1, perPage: PER_PAGE },
  }));
});

router.post('/admin/products/:id/status', async (req, res) => {
  const to = req.body.status === 'published' ? 'published' : req.body.status === 'archived' ? 'archived' : null;
  const p = await store.getAnyProduct(req.params.id);
  if (to === 'published' && p && !p.media.some((m) => m.media_type === 'image')) { setFlash(req, 'error', 'A product needs a photo before it can be published.'); return res.redirect(back(req, '/admin/products')); }
  const saved = to ? await store.setProductStatus(req.params.id, to) : null;
  setFlash(req, saved ? 'success' : 'error', saved ? '“' + saved.name + '” is now ' + (to === 'published' ? 'published' : 'archived') + '.' : 'The product could not be changed.');
  return res.redirect(back(req, '/admin/products'));
});

// ---------- orders, Fawry payments, deliveries and payouts (UC-42 .. UC-45) ----------
// Final Design p. 45: 4 stats, "Needs action / All orders", one card per order with a row per maker parcel and its action.
const RECENT_ORDERS = 100;
router.get('/admin/orders', async (req, res) => {
  const view = req.query.view === 'all' ? 'all' : 'action';
  const all = (await orders.listAllOrders()).slice(0, RECENT_ORDERS);
  const payouts = await orders.listPayouts();
  const payoutOf = new Map(payouts.map((m) => [m.vendor_order_id, m]));
  const fawry = await orders.pendingFawryPayments();
  const fawryOf = new Map(fawry.map((p) => [p.order_number, p]));
  // Paid orders, and cash-on-delivery orders (paid to the courier on delivery), are on their way.
  const onTheWay = (o, p) => (o.status === 'paid' || (o.cod && o.status === 'pending_payment')) && ['new', 'preparing', 'shipped'].includes(p.status);
  all.forEach((o) => {
    o.fawry_pending = fawryOf.get(o.order_number) || null;
    o.parcels.forEach((p) => { p.payout = payoutOf.get(p.id) || null; });
    o.needs_action = !!(o.fawry_pending && !o.fawry_pending.expired) || o.parcels.some((p) => onTheWay(o, p) || (p.payout && !p.payout.paid_at));
  });
  const needing = all.filter((o) => o.needs_action);
  res.render('pages/admin-orders', Object.assign({}, PORTAL, {
    title: 'Orders & payouts', view, list: view === 'all' ? all : needing, needCount: needing.length, recentMax: RECENT_ORDERS,
    stats: {
      awaiting: fawry.filter((p) => !p.expired).length,
      on_the_way: all.reduce((s, o) => s + o.parcels.filter((p) => onTheWay(o, p)).length, 0),
      payouts: payouts.filter((m) => !m.paid_at).length,
      orders: all.length,
    },
  }));
});

router.post('/admin/payments/:id/confirm', async (req, res) => {
  const order = await orders.confirmFawry(req.params.id);
  setFlash(req, order ? 'success' : 'error', order ? 'Fawry payment confirmed. Order ' + order.order_number + ' is paid and the makers can prepare it.' : 'This payment cannot be confirmed (already handled or the code expired).');
  res.redirect('/admin/orders' + (order ? '#o-' + order.order_number : ''));
});

router.post('/admin/vendor-orders/:id/deliver', async (req, res) => {
  const payout = await orders.markDelivered(req.params.id);
  if (!payout) { setFlash(req, 'error', 'Only a shipped parcel can be marked as delivered.'); return res.redirect('/admin/orders'); }
  // SD-5 message
  setFlash(req, 'success', 'Delivered' + (payout.cod_collected ? ' and EGP ' + payout.cod_collected.toLocaleString('en-US') + ' cash collected' : '') + '. ' + (payout.installment_deduction ? 'EGP ' + payout.installment_deduction.toLocaleString('en-US') + ' was collected for funding installments. ' : '') + 'Payout of EGP ' + payout.net_amount.toLocaleString('en-US') + ' created.');
  return res.redirect('/admin/orders');
});

// Cash on delivery: the buyer refused the parcel at the door.
router.post('/admin/vendor-orders/:id/refused', async (req, res) => {
  const order = await orders.refuseCod(req.params.id);
  setFlash(req, order ? 'success' : 'error', order ? 'Order ' + order.order_number + ' was canceled: the buyer refused the parcel. The pieces go back to the maker and the stock was restored.' : 'Only a shipped cash-on-delivery parcel can be marked as refused.');
  res.redirect('/admin/orders');
});

router.post('/admin/payouts/:id/paid', async (req, res) => {
  const m = await orders.markPayoutPaid(req.params.id);
  setFlash(req, m ? 'success' : 'error', m ? 'Payout marked as paid.' : 'This payout is not due yet (parcels must be delivered at least ' + rules.PAYOUT_DELAY_DAYS + ' days before the Sunday transfer).');
  res.redirect('/admin/orders');
});

router.post('/admin/payouts/pay-all', async (req, res) => {
  const due = (await orders.listPayouts()).filter((m) => m.eligible);
  for (const m of due) await orders.markPayoutPaid(m.id);
  setFlash(req, 'success', due.length ? payoutsWord(due.length) + ' marked as paid: EGP ' + due.reduce((s, m) => s + m.net_amount, 0).toLocaleString('en-US') + ' in total.' : 'No payouts are due.');
  res.redirect('/admin/orders');
});

// ---------- micro-funding (UC-46) ----------
router.get('/admin/funding', async (req, res) => {
  // Final Design p. 46: the policy and one table; requests waiting for Aseel's check come first, with their details.
  const all = await funding.allRequests();
  const ORDER = ['submitted', 'info_requested', 'under_review', 'approved', 'disbursed', 'repaying', 'repaid', 'defaulted', 'rejected'];
  all.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  for (const r of all.filter((x) => x.status === 'submitted')) r.record = await funding.trackRecord(r.maker_id);
  res.render('pages/admin-funding', Object.assign({}, PORTAL, { title: 'Micro-funding', requests: all, R: funding.rules }));
});

router.post('/admin/funding/:id/check', async (req, res) => {
  const r = await funding.adminCheck(req.params.id, String(req.body.action || ''), req.body.note);
  setFlash(req, r.error ? 'error' : 'success', r.error || (r.request.status === 'under_review' ? r.request.request_number + ' is now listed for funders.' : r.request.request_number + ' was marked not suitable.'));
  res.redirect('/admin/funding');
});

// ---------- content & revenue: promo codes (UC-52), messages (UC-53), incubator lessons (UC-47) ----------
// Final Design p. 47: one page — revenue tiles, service fees by month, promo codes, Contact Us messages, incubator lessons.
async function contentView(req, res, extra, status) {
  const editing = req.query.lesson ? await lessons.getLesson(req.query.lesson) : null;
  const revenue = await admin.monthlyRevenue();
  return res.status(status || 200).render('pages/admin-content', Object.assign({}, PORTAL, {
    title: 'Content & revenue', revenue, current: revenue[0],
    messages: await admin.listMessages(), promos: await admin.listPromoCodes(), lessons: await lessons.allLessons(), topics: lessons.TOPICS, types: lessons.TYPES,
    promoForm: { code: '', description: '', kind: 'percent', value: '', min_order: '0', max_uses: '', ends_at: '', first_order_only: false }, promoErrors: {},
    lessonForm: editing ? {
      title: editing.title, summary: editing.summary || '', topic: editing.topic, lesson_type: editing.lesson_type, video_url: editing.video_url || '',
      content: editing.content || '', duration_minutes: editing.duration_minutes ? String(editing.duration_minutes) : '', cover_image_url: editing.cover_image_url || '', is_featured: !!editing.is_featured,
    } : { title: '', summary: '', topic: '', lesson_type: 'article', video_url: '', content: '', duration_minutes: '', cover_image_url: '', is_featured: false },
    lessonErrors: {}, editing,
  }, extra));
}
router.get('/admin/content', (req, res) => contentView(req, res, {}));

router.post('/admin/messages/:id/read', async (req, res) => {
  await admin.markMessageRead(req.params.id);
  res.redirect('/admin/content#messages');
});

router.post('/admin/promo-codes', async (req, res) => {
  const b = req.body;
  const form = { code: String(b.code || '').trim().toUpperCase(), description: String(b.description || '').trim(), kind: b.kind, value: String(b.value || '').trim(), min_order: String(b.min_order || '').trim(), max_uses: String(b.max_uses || '').trim(), ends_at: String(b.ends_at || '').trim(), first_order_only: b.first_order_only === '1' };
  const data = Object.assign({}, form, { first_order_only: form.first_order_only ? '1' : '' });
  const errors = await admin.validatePromo(data);
  if (Object.keys(errors).length) return contentView(req, res, { promoForm: form, promoErrors: errors }, 422);
  const c = await admin.savePromo(data);
  setFlash(req, 'success', 'Promo code ' + c.code + ' created.');
  return res.redirect('/admin/content#promos');
});

router.post('/admin/promo-codes/:id/toggle', async (req, res) => {
  const c = await admin.togglePromo(req.params.id);
  setFlash(req, c ? 'success' : 'error', c ? c.code + ' is now ' + (c.is_active ? 'on' : 'off') + '.' : 'Code not found.');
  res.redirect('/admin/content#promos');
});

async function saveLessonHandler(req, res) {
  const id = req.params.id || null;
  const b = req.body;
  const form = { title: String(b.title || '').trim(), summary: String(b.summary || '').trim(), topic: b.topic, lesson_type: b.lesson_type, video_url: String(b.video_url || '').trim(), content: String(b.content || '').trim(), duration_minutes: String(b.duration_minutes || '').trim(), cover_image_url: String(b.cover_image_url || '').trim(), is_featured: b.is_featured === '1' };
  const errors = lessons.validateLesson(b);
  if (Object.keys(errors).length) return contentView(req, res, { lessonForm: form, lessonErrors: errors, editing: id ? await lessons.getLesson(id) : null }, 422);
  const l = await lessons.saveLesson(id, b, req.user.id);
  if (!l) { setFlash(req, 'error', 'Lesson not found.'); return res.redirect('/admin/content#lessons'); }
  setFlash(req, 'success', '“' + l.title + '” was saved' + (l.status === 'draft' ? ' as a draft. Publish it to show it to makers.' : '.'));
  return res.redirect('/admin/content#lessons');
}
router.post('/admin/lessons', saveLessonHandler);
router.post('/admin/lessons/:id', saveLessonHandler);

router.post('/admin/lessons/:id/status', async (req, res) => {
  const l = await lessons.setLessonStatus(req.params.id, req.body.status);
  setFlash(req, l ? 'success' : 'error', l ? '“' + l.title + '” is now ' + (l.status === 'published' ? 'published' : 'unpublished') + '.' : 'Lesson not found.');
  res.redirect('/admin/content#lessons');
});

module.exports = router;
