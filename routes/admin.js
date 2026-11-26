// Admin Panel — UC-39 .. UC-47, UC-52, UC-53. BR-08 (approval), BR-19 (Sunday payouts), BR-21 (Aseel check). AD-1, AD-4, AD-5.
const router = require('express').Router();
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

// ---------- overview & revenue (UC-39) ----------
router.get('/admin', (req, res) => {
  res.render('pages/admin-dashboard', Object.assign({}, PORTAL, { title: 'Admin overview', o: admin.overview() }));
});

// ---------- users (UC-40) ----------
router.get('/admin/users', (req, res) => {
  const f = {
    role: ['buyer', 'maker', 'funder', 'admin'].includes(req.query.role) ? req.query.role : '',
    status: ['pending', 'active', 'suspended', 'declined'].includes(req.query.status) ? req.query.status : '',
    q: String(req.query.q || '').trim().slice(0, 80),
  };
  res.render('pages/admin-users', Object.assign({}, PORTAL, { title: 'Users', f, users: admin.listUsers(f), pendingCount: admin.listUsers({ status: 'pending' }).length }));
});

router.post('/admin/users/:id/:action', (req, res) => {
  const r = admin.changeUserStatus(req.user.id, req.params.id, req.params.action);
  const words = { approve: 'approved and verified', decline: 'declined', suspend: 'suspended', reactivate: 'reactivated' };
  setFlash(req, r.error ? 'error' : 'success', r.error || r.user.full_name + ' was ' + words[req.params.action] + '.');
  res.redirect(back(req, '/admin/users'));
});

// ---------- products (UC-41) ----------
router.get('/admin/products', (req, res) => {
  const f = { status: ['draft', 'published', 'archived'].includes(req.query.status) ? req.query.status : '', q: String(req.query.q || '').trim().slice(0, 80) };
  res.render('pages/admin-products', Object.assign({}, PORTAL, { title: 'Products', f, products: admin.listAllProducts(f) }));
});

router.post('/admin/products/:id/status', (req, res) => {
  const to = req.body.status === 'published' ? 'published' : req.body.status === 'archived' ? 'archived' : null;
  const p = store.getAnyProduct(req.params.id);
  if (to === 'published' && p && !p.media.some((m) => m.media_type === 'image')) { setFlash(req, 'error', 'A product needs a photo before it can be published.'); return res.redirect(back(req, '/admin/products')); }
  const saved = to ? store.setProductStatus(req.params.id, to) : null;
  setFlash(req, saved ? 'success' : 'error', saved ? '“' + saved.name + '” is now ' + (to === 'published' ? 'published' : 'archived') + '.' : 'The product could not be changed.');
  return res.redirect(back(req, '/admin/products'));
});

// ---------- orders, Fawry payments, deliveries and payouts (UC-42 .. UC-45) ----------
const ORDER_TABS = [['fawry', 'Fawry to confirm'], ['deliveries', 'Parcels to deliver'], ['payouts', 'Payouts'], ['orders', 'All orders']];
router.get('/admin/orders', (req, res) => {
  const tab = ORDER_TABS.some((t) => t[0] === req.query.tab) ? req.query.tab : 'fawry';
  const all = orders.listAllOrders();
  const shipped = [];
  all.forEach((o) => o.parcels.filter((p) => p.status === 'shipped').forEach((p) => shipped.push(Object.assign({}, p, { order_number: o.order_number, buyer_name: o.buyer_name }))));
  const payouts = orders.listPayouts();
  const fawry = orders.pendingFawryPayments();
  res.render('pages/admin-orders', Object.assign({}, PORTAL, {
    title: 'Orders & payouts', tab,
    tabs: ORDER_TABS.map(([k, t]) => ({ key: k, label: t, n: { fawry: fawry.filter((p) => !p.expired).length, deliveries: shipped.length, payouts: payouts.filter((m) => m.eligible).length, orders: all.length }[k] })),
    orders: all, fawry, shipped, payouts, nextSunday: rules.nextSunday(), delayDays: rules.PAYOUT_DELAY_DAYS, isSunday: new Date().getDay() === 0,
  }));
});

router.post('/admin/payments/:id/confirm', (req, res) => {
  const order = orders.confirmFawry(req.params.id);
  setFlash(req, order ? 'success' : 'error', order ? 'Fawry payment confirmed. Order ' + order.order_number + ' is paid and the makers can prepare it.' : 'This payment cannot be confirmed (already handled or the code expired).');
  res.redirect('/admin/orders?tab=fawry');
});

router.post('/admin/vendor-orders/:id/deliver', (req, res) => {
  const payout = orders.markDelivered(req.params.id);
  if (!payout) { setFlash(req, 'error', 'Only a shipped parcel can be marked as delivered.'); return res.redirect('/admin/orders?tab=deliveries'); }
  // SD-5 message
  setFlash(req, 'success', 'Delivered. ' + (payout.installment_deduction ? 'EGP ' + payout.installment_deduction.toLocaleString('en-US') + ' was collected for funding installments. ' : '') + 'Payout of EGP ' + payout.net_amount.toLocaleString('en-US') + ' created.');
  return res.redirect('/admin/orders?tab=deliveries');
});

router.post('/admin/payouts/:id/paid', (req, res) => {
  const m = orders.markPayoutPaid(req.params.id);
  setFlash(req, m ? 'success' : 'error', m ? 'Payout marked as paid.' : 'This payout is not due yet (parcels must be delivered at least ' + rules.PAYOUT_DELAY_DAYS + ' days before the Sunday transfer).');
  res.redirect('/admin/orders?tab=payouts');
});

router.post('/admin/payouts/pay-all', (req, res) => {
  const due = orders.listPayouts().filter((m) => m.eligible);
  due.forEach((m) => orders.markPayoutPaid(m.id));
  setFlash(req, 'success', due.length ? plural(due.length) + ' marked as paid: EGP ' + due.reduce((s, m) => s + m.net_amount, 0).toLocaleString('en-US') + ' in total.' : 'No payouts are due.');
  res.redirect('/admin/orders?tab=payouts');
});
const plural = (n) => n + ' payout' + (n === 1 ? '' : 's');

// ---------- micro-funding (UC-46) ----------
router.get('/admin/funding', (req, res) => {
  const all = funding.allRequests();
  const status = req.query.status || '';
  res.render('pages/admin-funding', Object.assign({}, PORTAL, {
    title: 'Micro-funding', status, toCheck: all.filter((r) => r.status === 'submitted'),
    requests: status ? all.filter((r) => r.status === status) : all.filter((r) => r.status !== 'submitted'),
    repaying: all.filter((r) => r.status === 'repaying'), R: funding.rules, recordOf: funding.trackRecord,
  }));
});

router.post('/admin/funding/:id/check', (req, res) => {
  const r = funding.adminCheck(req.params.id, String(req.body.action || ''), req.body.note);
  setFlash(req, r.error ? 'error' : 'success', r.error || (r.request.status === 'under_review' ? r.request.request_number + ' is now listed for funders.' : r.request.request_number + ' was marked not suitable.'));
  res.redirect('/admin/funding');
});

// ---------- content & revenue: promo codes (UC-52), messages (UC-53), incubator lessons (UC-47) ----------
const CONTENT_TABS = [['messages', 'Messages'], ['promos', 'Promo codes'], ['lessons', 'Incubator lessons'], ['revenue', 'Revenue']];
function contentView(req, res, extra, status) {
  const tab = CONTENT_TABS.some((t) => t[0] === (extra.tab || req.query.tab)) ? (extra.tab || req.query.tab) : 'messages';
  const editing = req.query.lesson ? lessons.getLesson(req.query.lesson) : null;
  const messages = admin.listMessages();
  return res.status(status || 200).render('pages/admin-content', Object.assign({}, PORTAL, {
    title: 'Content & revenue', tab, tabs: CONTENT_TABS.map(([k, t]) => ({ key: k, label: t, n: k === 'messages' ? messages.filter((m) => m.status === 'new').length : null })),
    messages, promos: admin.listPromoCodes(), lessons: lessons.allLessons(), topics: lessons.TOPICS, types: lessons.TYPES,
    o: admin.overview(),
    promoForm: { code: '', description: '', kind: 'percent', value: '', min_order: '0', max_uses: '', ends_at: '', first_order_only: false }, promoErrors: {},
    lessonForm: editing ? {
      title: editing.title, summary: editing.summary || '', topic: editing.topic, lesson_type: editing.lesson_type, video_url: editing.video_url || '',
      content: editing.content || '', duration_minutes: editing.duration_minutes ? String(editing.duration_minutes) : '', cover_image_url: editing.cover_image_url || '', is_featured: !!editing.is_featured,
    } : { title: '', summary: '', topic: '', lesson_type: 'article', video_url: '', content: '', duration_minutes: '', cover_image_url: '', is_featured: false },
    lessonErrors: {}, editing,
  }, extra));
}
router.get('/admin/content', (req, res) => contentView(req, res, {}));

router.post('/admin/messages/:id/read', (req, res) => {
  admin.markMessageRead(req.params.id);
  res.redirect('/admin/content?tab=messages');
});

router.post('/admin/promo-codes', (req, res) => {
  const b = req.body;
  const form = { code: String(b.code || '').trim().toUpperCase(), description: String(b.description || '').trim(), kind: b.kind, value: String(b.value || '').trim(), min_order: String(b.min_order || '').trim(), max_uses: String(b.max_uses || '').trim(), ends_at: String(b.ends_at || '').trim(), first_order_only: b.first_order_only === '1' };
  const errors = admin.validatePromo(Object.assign({}, form, { first_order_only: form.first_order_only ? '1' : '' }));
  if (Object.keys(errors).length) return contentView(req, res, { tab: 'promos', promoForm: form, promoErrors: errors }, 422);
  const c = admin.savePromo(Object.assign({}, form, { first_order_only: form.first_order_only ? '1' : '' }));
  setFlash(req, 'success', 'Promo code ' + c.code + ' created.');
  return res.redirect('/admin/content?tab=promos');
});

router.post('/admin/promo-codes/:id/toggle', (req, res) => {
  const c = admin.togglePromo(req.params.id);
  setFlash(req, c ? 'success' : 'error', c ? c.code + ' is now ' + (c.is_active ? 'on' : 'off') + '.' : 'Code not found.');
  res.redirect('/admin/content?tab=promos');
});

function saveLessonHandler(req, res) {
  const id = req.params.id || null;
  const b = req.body;
  const form = { title: String(b.title || '').trim(), summary: String(b.summary || '').trim(), topic: b.topic, lesson_type: b.lesson_type, video_url: String(b.video_url || '').trim(), content: String(b.content || '').trim(), duration_minutes: String(b.duration_minutes || '').trim(), cover_image_url: String(b.cover_image_url || '').trim(), is_featured: b.is_featured === '1' };
  const errors = lessons.validateLesson(b);
  if (Object.keys(errors).length) return contentView(req, res, { tab: 'lessons', lessonForm: form, lessonErrors: errors, editing: id ? lessons.getLesson(id) : null }, 422);
  const l = lessons.saveLesson(id, b, req.user.id);
  setFlash(req, 'success', '“' + l.title + '” was saved' + (l.status === 'draft' ? ' as a draft. Publish it to show it to makers.' : '.'));
  return res.redirect('/admin/content?tab=lessons');
}
router.post('/admin/lessons', saveLessonHandler);
router.post('/admin/lessons/:id', saveLessonHandler);

router.post('/admin/lessons/:id/status', (req, res) => {
  const l = lessons.setLessonStatus(req.params.id, req.body.status);
  setFlash(req, l ? 'success' : 'error', l ? '“' + l.title + '” is now ' + (l.status === 'published' ? 'published' : 'unpublished') + '.' : 'Lesson not found.');
  res.redirect('/admin/content?tab=lessons');
});

module.exports = router;
