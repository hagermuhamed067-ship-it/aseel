// Customer Portal: cart (UC-13, UC-50), checkout (UC-14, UC-15), payment (UC-16, UC-54), orders (UC-12, UC-17, UC-51, UC-55, UC-56).
const router = require('../lib/router')();
const store = require('../data/store');
const orders = require('../data/orders');
const rules = require('../lib/order-rules');
const { setFlash } = require('../middleware/locals');
const { requirePortal } = require('../middleware/auth');
const { uploader, handleUpload, publicUrl } = require('../lib/uploads');

const buyer = requirePortal('buyer');
const PORTAL = { layout: 'layouts/portal' };
const METHODS = ['card', 'mobile_wallet', 'fawry', 'cod'];
// Cash on delivery needs every piece from one maker: one parcel, one courier collecting the cash.
const oneMaker = (lines) => new Set(lines.map((l) => l.product && l.product.maker_id)).size === 1;
const GOVERNORATES = require('../data/mock/governorates');
const shippingOf = async (req) => ((await store.shippingRate(req.session.shippingMethod)) ? req.session.shippingMethod : (await store.listShippingRates())[0].method);
// The saved address chosen on the cart ("Ship to"), or the default one.
async function chosenAddress(req) {
  const list = await orders.listAddresses(req.user.id);
  return { list, address: list.find((a) => a.id === req.session.addressId) || list[0] || null };
}

// ---------- cart ----------
router.get('/cart', buyer, async (req, res) => {
  const method = await shippingOf(req);
  const summary = await orders.cartSummary(req.user.id, { promoCode: req.session.promoCode, shippingMethod: method });
  const { list, address } = await chosenAddress(req);
  res.render('pages/cart', {
    title: 'Your cart', summary, addresses: list, addressId: address ? address.id : null, shippingEta: (await store.shippingRate(method)).eta_text,
  });
});

router.post('/cart/address', buyer, async (req, res) => {
  const list = await orders.listAddresses(req.user.id);
  if (list.some((a) => a.id === req.body.address_id)) req.session.addressId = req.body.address_id;
  res.redirect('/cart');
});

router.post('/cart/update', buyer, async (req, res) => {
  const q = await orders.setCartQuantity(req.user.id, String(req.body.product_id || ''), req.body.quantity);
  if (q === null) setFlash(req, 'error', 'This piece is not in your cart.');
  res.redirect('/cart');
});

router.post('/cart/remove', buyer, async (req, res) => {
  const id = String(req.body.product_id || '');
  const p = await store.getAnyProduct(id);
  if (await orders.removeFromCart(req.user.id, id)) setFlash(req, 'success', '“' + (p ? p.name : 'The piece') + '” was removed from your cart.');
  res.redirect('/cart');
});

router.post('/cart/shipping', buyer, async (req, res) => {
  if (await store.shippingRate(req.body.shipping_method)) req.session.shippingMethod = req.body.shipping_method;
  res.redirect(req.body.back === 'checkout' ? '/checkout' : '/cart');
});

router.post('/cart/promo', buyer, async (req, res) => {
  const code = String(req.body.code || '').trim();
  if (!code) { setFlash(req, 'error', 'Please enter a promo code.'); return res.redirect('/cart'); }
  const s = await orders.cartSummary(req.user.id, { promoCode: code, shippingMethod: await shippingOf(req) });
  if (!s.promo.ok) { setFlash(req, 'error', s.promo.code + ': ' + s.promo.reason); return res.redirect('/cart'); }
  req.session.promoCode = s.promo.code;
  setFlash(req, 'success', 'Code ' + s.promo.code + ' applied. You save EGP ' + s.discount.toLocaleString('en-US') + '.');
  return res.redirect('/cart');
});

router.post('/cart/promo/remove', buyer, (req, res) => {
  delete req.session.promoCode;
  setFlash(req, 'success', 'The promo code was removed.');
  res.redirect(req.body.back === 'checkout' ? '/checkout' : '/cart');
});

// ---------- checkout ----------
async function checkoutView(req, res, form, errors, status) {
  const summary = await orders.cartSummary(req.user.id, { promoCode: req.session.promoCode, shippingMethod: form.shipping_method });
  return res.status(status || 200).render('pages/checkout', {
    title: 'Checkout', summary, form, errors, governorates: GOVERNORATES, shippingRates: await store.listShippingRates(), methods: METHODS,
    codAllowed: oneMaker(summary.lines),
  });
}

// The form starts filled with the address chosen on the cart (Final Design p. 20).
router.get('/checkout', buyer, async (req, res) => {
  const method = await shippingOf(req);
  const summary = await orders.cartSummary(req.user.id, { promoCode: req.session.promoCode, shippingMethod: method });
  if (!summary.lines.length) { setFlash(req, 'error', 'Your cart is empty.'); return res.redirect('/cart'); }
  if (!summary.canCheckout) { setFlash(req, 'error', 'Please update your cart: some pieces are no longer available in that quantity.'); return res.redirect('/cart'); }
  const { address: a } = await chosenAddress(req);
  return checkoutView(req, res, {
    full_name: a ? a.full_name : req.user.full_name, phone: a ? a.phone : (req.user.phone || ''), street: a ? a.street : '', city: a ? a.city : '', governorate: a ? a.governorate : '',
    save_address: true, shipping_method: method, payment_method: 'card', wallet_phone: a ? a.phone : (req.user.phone || ''),
  }, {});
});

router.post('/checkout', buyer, async (req, res) => {
  const b = req.body;
  const form = {
    full_name: String(b.full_name || '').trim(), phone: String(b.phone || '').trim(),
    street: String(b.street || '').trim(), city: String(b.city || '').trim(), governorate: String(b.governorate || '').trim(),
    save_address: b.save_address === '1', shipping_method: String(b.shipping_method || ''), payment_method: String(b.payment_method || ''),
    wallet_phone: String(b.wallet_phone || '').trim(),
  };
  const errors = {};
  if (form.full_name.length < 2) errors.full_name = 'Enter the name of the person who receives the parcel.';
  if (!store.isPhone(form.phone)) errors.phone = 'Enter a valid phone number for the courier.';
  if (form.street.length < 5) errors.street = 'Enter the street, building and apartment.';
  if (form.city.length < 2) errors.city = 'Enter the city or area.';
  if (!GOVERNORATES.includes(form.governorate)) errors.governorate = 'Choose the governorate.';
  const address = { full_name: form.full_name, phone: store.normPhone(form.phone), street: form.street, city: form.city, governorate: form.governorate };
  if (!(await store.shippingRate(form.shipping_method))) errors.shipping_method = 'Choose a shipping method.';
  if (!METHODS.includes(form.payment_method)) errors.payment_method = 'Choose how you want to pay.';
  if (form.payment_method === 'mobile_wallet' && !store.isPhone(form.wallet_phone)) errors.wallet_phone = 'Enter the phone number of your mobile wallet.';
  if (form.payment_method === 'cod' && !oneMaker(await orders.cartLines(req.user.id))) errors.payment_method = orders.COD_ONE_MAKER;
  if (Object.keys(errors).length) return checkoutView(req, res, form, errors, 422);

  const result = await orders.placeOrder(req.user.id, { address, shippingMethod: form.shipping_method, paymentMethod: form.payment_method, walletPhone: form.wallet_phone, promoCode: req.session.promoCode });
  if (result.error) { setFlash(req, 'error', result.error); return res.redirect('/cart'); }
  if (form.save_address) req.session.addressId = (await orders.saveAddress(req.user.id, address, false)).id;   // an existing identical address is reused
  delete req.session.promoCode;
  req.session.shippingMethod = form.shipping_method;
  if (form.payment_method === 'card') return res.redirect('/orders/' + result.order.order_number + '/pay');
  return res.redirect('/orders/' + result.order.order_number + '?placed=1');
});

// ---------- secure card page (simulated Paymob page, BR-10) ----------
async function loadOrder(req, res, next) {
  const order = await orders.buyerOrder(req.user.id, req.params.number);
  if (!order) return res.status(404).render('pages/not-found', { title: 'Order not found' });
  req.order = order;
  return next();
}

router.get('/orders/:number/pay', buyer, loadOrder, async (req, res) => {
  if (req.order.status !== 'pending_payment') { setFlash(req, 'success', 'This order is already paid.'); return res.redirect('/orders/' + req.order.order_number); }
  await orders.startCardAttempt(req.order);
  return res.render('pages/card-payment', { title: 'Secure card payment', order: await orders.orderView(req.order), declined: false, errors: {}, declinedCard: orders.DECLINED_TEST_CARD });
});

const luhn = (num) => {
  let sum = 0;
  let alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = parseInt(num[i], 10);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
};

router.post('/orders/:number/pay', buyer, loadOrder, async (req, res) => {
  if (req.order.status !== 'pending_payment') return res.redirect('/orders/' + req.order.order_number);
  // The card fields are only checked here and passed to the (simulated) gateway — they are never stored or logged.
  const number = String(req.body.card_number || '').replace(/\D/g, '');
  const expiry = String(req.body.expiry || '').trim();
  const cvc = String(req.body.cvc || '').trim();
  const name = String(req.body.card_name || '').trim();
  const errors = {};
  if (number.length < 13 || number.length > 19 || !luhn(number)) errors.card_number = 'Enter a valid card number.';
  const m = expiry.match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m || +m[1] < 1 || +m[1] > 12 || new Date(2000 + +m[2], +m[1], 1) <= new Date()) errors.expiry = 'Enter a valid expiry date (MM/YY).';
  if (!/^\d{3,4}$/.test(cvc)) errors.cvc = 'Enter the 3 or 4 digits on the back of the card.';
  if (name.length < 2) errors.card_name = 'Enter the name on the card.';
  const view = async (declined, status) => res.status(status).render('pages/card-payment', { title: 'Secure card payment', order: await orders.orderView(req.order), declined, errors, declinedCard: orders.DECLINED_TEST_CARD });
  if (Object.keys(errors).length) return view(false, 422);
  const result = await orders.payByCard(req.order, number);
  if (result.declined) return view(true, 402);
  return res.redirect('/orders/' + req.order.order_number + '?paid=1');
});

// ---------- Customer portal (Final Design pp. 24–27) ----------
const ACTIVE = ['pending_payment', 'paid', 'cod_confirmed', 'partly_shipped', 'shipped', 'partly_delivered'];
// Orders on their way come first (as in the design), then orders still waiting for payment.
const onTheWayFirst = (list) => list.filter((o) => ACTIVE.includes(o.shown_status) && o.shown_status !== 'pending_payment')
  .concat(list.filter((o) => o.shown_status === 'pending_payment'));

// Overview: the latest order still on its way (tracking), the order history and favorites.
router.get('/account', buyer, async (req, res) => {
  const list = await orders.listBuyerOrders(req.user.id);
  res.render('pages/orders', Object.assign({}, PORTAL, {
    title: 'My account', mode: 'overview', orders: list, tracking: onTheWayFirst(list).slice(0, 1),
    favorites: await store.listFavorites(req.user.id), shippingRates: await store.listShippingRates(),
  }));
});

// Orders & tracking: every order still on its way, then the full history.
router.get('/account/orders', buyer, async (req, res) => {
  const list = await orders.listBuyerOrders(req.user.id);
  res.render('pages/orders', Object.assign({}, PORTAL, {
    title: 'Orders & tracking', mode: 'orders', orders: list, tracking: onTheWayFirst(list),
    favorites: [], shippingRates: await store.listShippingRates(),
  }));
});

router.get('/account/favorites', buyer, async (req, res) => {
  res.render('pages/favorites', Object.assign({}, PORTAL, { title: 'Favorites', favorites: await store.listFavorites(req.user.id) }));
});

router.get('/orders/:number', buyer, loadOrder, async (req, res) => {
  res.render('pages/order-details', Object.assign({}, PORTAL, {
    title: 'Order ' + req.order.order_number, order: await orders.orderView(req.order), thankYou: req.query.paid === '1' || req.query.placed === '1',
    refundText: rules.REFUND_DAYS_TEXT, damageHours: rules.DAMAGE_REPORT_HOURS, fawryHours: rules.FAWRY_CODE_HOURS,
  }));
});

router.post('/orders/:number/cancel', buyer, loadOrder, async (req, res) => {
  const wasPaid = req.order.status === 'paid';
  if (!(await orders.cancelOrder(req.order, 'Canceled by the buyer before shipping.'))) setFlash(req, 'error', 'This order can no longer be canceled: a parcel has already shipped.');
  else setFlash(req, 'success', 'This order was canceled.' + (wasPaid ? ' Your payment will be refunded to the original method within ' + rules.REFUND_DAYS_TEXT + '.' : ''));
  res.redirect('/orders/' + req.order.order_number);
});

router.post('/orders/:number/fawry-code', buyer, loadOrder, async (req, res) => {
  const p = await orders.renewFawryCode(req.order);
  setFlash(req, p ? 'success' : 'error', p ? 'Your new Fawry code is ' + p.provider_reference + '. It is valid for ' + rules.FAWRY_CODE_HOURS + ' hours.' : 'A new code is only available after the current code has expired.');
  res.redirect('/orders/' + req.order.order_number);
});

router.post('/orders/:number/wallet-confirm', buyer, loadOrder, async (req, res) => {
  const ok = await orders.confirmWallet(req.order);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Payment received from your mobile wallet. Thank you!' : 'There is no wallet payment waiting for this order.');
  res.redirect('/orders/' + req.order.order_number);
});

router.post('/orders/:number/rate', buyer, loadOrder, async (req, res) => {
  const r = await orders.rateItem(req.order, String(req.body.order_item_id || ''), req.user.id, req.body.rating, req.body.comment);
  setFlash(req, r.error ? 'error' : 'success', r.error || 'Thank you for your rating! It now appears on the product page and in the maker\'s track record.');
  res.redirect('/orders/' + req.order.order_number + '#parcel-' + (req.body.vendor_order_id || ''));
});

const damageUpload = handleUpload(uploader('damage', { photo: ['image'] }, { maxSizeMb: 10, maxFiles: 1 }));
router.post('/orders/:number/damage', buyer, loadOrder, damageUpload, async (req, res) => {
  const file = req.files && req.files.photo && req.files.photo[0];
  if (!file) { setFlash(req, 'error', (req.uploadErrors || []).concat('Please add a photo of the damaged piece (JPG, PNG or WebP).')[0]); return res.redirect('/orders/' + req.order.order_number); }
  const msg = await orders.reportDamage(req.order, String(req.body.vendor_order_id || ''), {
    orderItemId: String(req.body.order_item_id || ''), note: String(req.body.note || '').trim().slice(0, 1000), photoUrl: publicUrl('damage', file), buyer: req.user,
  });
  setFlash(req, msg ? 'success' : 'error', msg ? 'Your report was sent to Aseel support. We will contact you about a replacement or compensation.' : 'Damage can only be reported within 48 hours of delivery.');
  return res.redirect('/orders/' + req.order.order_number);
});

module.exports = router;
