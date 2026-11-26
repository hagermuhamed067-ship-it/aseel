// Cart summary, promo codes, addresses, checkout, payments, order tracking, cancellation, damage reports and ratings
// (UC-13 .. UC-17, UC-25, UC-42 .. UC-45, UC-50, UC-51, UC-54 .. UC-56) — AD-3, AD-4, AD-6, SD-3, SD-5, SD-6.
const crypto = require('crypto');
const db = require('./db');
const store = require('./store');
const { orderLine, feeRateFor } = require('../lib/pricing');
const rules = require('../lib/order-rules');
const { collectDueInstallments, markLate } = require('../lib/funding-rules');

const now = () => new Date().toISOString();
const newId = db.newId;
const byNewest = (k) => (a, b) => new Date(b[k]) - new Date(a[k]);

// ---------- promo codes (UC-50, BR-11, BR-18) ----------
const findPromo = (code) => db.promoCodes.find((c) => c.code.toLowerCase() === String(code || '').trim().toLowerCase()) || null;
const buyerUsedCodeIds = (buyerId) => db.promoUses.filter((u) => u.buyer_id === buyerId).map((u) => u.promo_code_id);
// Canceled orders do not count as a "first order" (BR-18).
const buyerHasOrders = (buyerId) => db.orders.some((o) => o.buyer_id === buyerId && o.status !== 'cancelled');

// ---------- cart (UC-13) ----------
function cartLines(buyerId) {
  return db.cartItems.filter((c) => c.user_id === buyerId)
    .sort((a, b) => new Date(a.added_at) - new Date(b.added_at))
    .map((c) => {
      const raw = db.products.find((p) => p.id === c.product_id);
      const p = raw ? store.enrich(raw) : null;
      const available = !!p && p.status === 'published' && (store.findUserById(p.maker_id) || {}).status === 'active';
      const stock = p ? p.stock_quantity : 0;
      const issue = !available ? 'This piece is no longer available.' : stock < 1 ? 'Sold out.' : c.quantity > stock ? 'Only ' + stock + ' left.' : null;
      const qty = c.quantity;
      const line = p ? orderLine(p.maker_price, p.service_fee_rate, qty) : null;
      return { product_id: c.product_id, quantity: qty, product: p, available: available && stock > 0, stock, issue, line };
    });
}

function setCartQuantity(buyerId, productId, quantity) {
  const row = db.cartItems.find((c) => c.user_id === buyerId && c.product_id === productId);
  if (!row) return null;
  const p = db.products.find((x) => x.id === productId);
  const q = Math.max(1, Math.min(p ? Math.max(1, p.stock_quantity) : 1, parseInt(quantity, 10) || 1));
  row.quantity = q;
  return q;
}
function removeFromCart(buyerId, productId) {
  const i = db.cartItems.findIndex((c) => c.user_id === buyerId && c.product_id === productId);
  if (i >= 0) db.cartItems.splice(i, 1);
  return i >= 0;
}

// Totals of the cart: items (buyer prices) + shipping − discount (BR-04, BR-11).
function cartSummary(buyerId, { promoCode, shippingMethod } = {}) {
  const lines = cartLines(buyerId);
  const ok = lines.filter((l) => l.available && !l.issue);
  const itemsTotal = ok.reduce((s, l) => s + l.line.line_buyer_total, 0);
  const feesTotal = ok.reduce((s, l) => s + l.line.line_service_fee, 0);
  const rate = shippingMethod ? store.shippingRate(shippingMethod) : null;
  const shippingFee = ok.length && rate ? rate.price : 0;
  let promo = null;
  let discount = 0;
  if (promoCode) {
    const code = findPromo(promoCode);
    const check = rules.checkPromo(code, { itemsTotal, buyerUsedCodeIds: buyerUsedCodeIds(buyerId), buyerHasOrders: buyerHasOrders(buyerId) });
    promo = { code: code ? code.code : String(promoCode).toUpperCase(), ok: check.ok, reason: check.reason, description: code ? code.description : null };
    if (check.ok) discount = rules.promoDiscount(code, itemsTotal, feesTotal);
  }
  const makers = new Set(ok.map((l) => l.product.maker_id));
  return {
    lines, itemsTotal, feesTotal, shippingFee, shippingMethod: rate ? rate.method : null, discount, promo,
    grandTotal: itemsTotal + shippingFee - discount, parcels: makers.size,
    count: lines.reduce((s, l) => s + l.quantity, 0), hasIssues: lines.some((l) => l.issue), canCheckout: ok.length > 0 && !lines.some((l) => l.issue),
  };
}

// ---------- addresses (UC-15) ----------
const listAddresses = (userId) => db.addresses.filter((a) => a.user_id === userId).sort((a, b) => (b.is_default ? 1 : 0) - (a.is_default ? 1 : 0));
function saveAddress(userId, a, makeDefault) {
  const exists = db.addresses.find((x) => x.user_id === userId && x.street === a.street && x.city === a.city && x.governorate === a.governorate && x.phone === a.phone);
  if (exists) { if (makeDefault) setDefaultAddress(userId, exists.id); return exists; }
  const row = Object.assign({ id: newId('ad'), user_id: userId, is_default: false, created_at: now() }, a);
  db.addresses.push(row);
  if (makeDefault || listAddresses(userId).length === 1) setDefaultAddress(userId, row.id);
  return row;
}
function setDefaultAddress(userId, id) { db.addresses.forEach((x) => { if (x.user_id === userId) x.is_default = x.id === id; }); }

// ---------- checkout (UC-14 .. UC-16, AD-3, SD-3) ----------
function nextOrderNumber() {
  const max = db.orders.reduce((m, o) => Math.max(m, parseInt(o.order_number.replace('AS-', ''), 10) || 0), 10000);
  return 'AS-' + (max + 1);
}
const fawryReference = () => String(crypto.randomInt(10000000000, 99999999999));
const paymobReference = () => 'PMB-' + crypto.randomBytes(5).toString('hex').toUpperCase();

// Everything is checked first, then the order is written in one go (the database does this in one transaction, NFR-03).
function placeOrder(buyerId, { address, shippingMethod, paymentMethod, walletPhone, promoCode }) {
  const summary = cartSummary(buyerId, { promoCode, shippingMethod });
  if (!summary.lines.length) return { error: 'Your cart is empty.' };
  const short = summary.lines.find((l) => l.issue);
  if (short) return { error: '“' + (short.product ? short.product.name : 'A piece') + '”: ' + short.issue + ' Please update your cart.' };
  if (promoCode && summary.promo && !summary.promo.ok) return { error: summary.promo.reason };

  const order = {
    id: newId('o'), order_number: nextOrderNumber(), buyer_id: buyerId, shipping_address: address,
    shipping_method: shippingMethod, items_total: summary.itemsTotal, shipping_fee: summary.shippingFee,
    promo_code_id: null, discount_amount: summary.discount, grand_total: summary.grandTotal,
    status: 'pending_payment', placed_at: now(), cancelled_at: null, cancel_reason: null,
  };
  // One parcel (vendor order) per maker, with a snapshot of name, maker price and fee rate (BR-03, BR-04, BR-22).
  const byMaker = new Map();
  summary.lines.forEach((l) => { if (!byMaker.has(l.product.maker_id)) byMaker.set(l.product.maker_id, []); byMaker.get(l.product.maker_id).push(l); });
  byMaker.forEach((lines, makerId) => {
    const vo = { id: newId('vo'), order_id: order.id, maker_id: makerId, status: 'new', maker_total: 0, service_fee_total: 0, buyer_total: 0, courier: null, tracking_number: null, shipped_at: null, delivered_at: null, created_at: order.placed_at };
    lines.forEach((l) => {
      const rate = feeRateFor(db.makerType(makerId));
      const item = Object.assign({ id: newId('oi'), vendor_order_id: vo.id, product_id: l.product.id, product_name: l.product.name, quantity: l.quantity, unit_maker_price: l.product.maker_price, service_fee_rate: rate }, orderLine(l.product.maker_price, rate, l.quantity));
      db.orderItems.push(item);
      vo.maker_total += item.line_maker_total;
      vo.service_fee_total += item.line_service_fee;
      vo.buyer_total += item.line_buyer_total;
      db.products.find((p) => p.id === l.product.id).stock_quantity -= l.quantity;   // reduce stock
    });
    db.vendorOrders.push(vo);
  });
  if (summary.promo && summary.promo.ok && summary.discount > 0) {
    const code = findPromo(summary.promo.code);
    order.promo_code_id = code.id;
    code.used_count += 1;
    db.promoUses.push({ promo_code_id: code.id, buyer_id: buyerId, order_id: order.id });
  }
  db.orders.push(order);
  db.payments.push({
    id: newId('pay'), order_id: order.id, method: paymentMethod,
    provider: paymentMethod === 'fawry' ? 'fawry' : 'paymob',
    provider_reference: paymentMethod === 'fawry' ? fawryReference() : paymobReference(),
    wallet_phone: paymentMethod === 'mobile_wallet' ? store.normPhone(walletPhone) : null,   // BR-10: only the wallet phone is stored
    amount: order.grand_total, status: 'pending', paid_at: null, created_at: now(),
  });
  db.cartItems.splice(0, db.cartItems.length, ...db.cartItems.filter((c) => c.user_id !== buyerId));   // clear the cart
  return { order };
}

// ---------- payments ----------
const latestPayment = (orderId) => db.payments.filter((p) => p.order_id === orderId).sort(byNewest('created_at'))[0] || null;
const findOrderByNumber = (number) => db.orders.find((o) => o.order_number === number) || null;
const buyerOrder = (buyerId, number) => { const o = findOrderByNumber(number); return o && o.buyer_id === buyerId ? o : null; };

function markOrderPaid(order, payment) {
  payment.status = 'succeeded';
  payment.paid_at = now();
  order.status = 'paid';
}

// Card: a new attempt is started on the secure card page (UC-16). A declined card leaves the order awaiting payment.
function startCardAttempt(order) {
  if (order.status !== 'pending_payment') return null;
  const last = latestPayment(order.id);
  if (last && last.method === 'card' && last.status === 'pending') return last;
  if (last && last.status === 'pending') last.status = 'failed';   // close an open wallet / Fawry request
  const pay = { id: newId('pay'), order_id: order.id, method: 'card', provider: 'paymob', provider_reference: paymobReference(), wallet_phone: null, amount: order.grand_total, status: 'pending', paid_at: null, created_at: now() };
  db.payments.push(pay);
  return pay;
}
// The card details are checked by the (simulated) gateway and never stored (BR-10). Test card 4000 0000 0000 0002 is declined.
const DECLINED_TEST_CARD = '4000000000000002';
function payByCard(order, cardNumber) {
  const pay = startCardAttempt(order);
  if (!pay) return { error: 'This order does not need a payment.' };
  if (String(cardNumber).replace(/\D/g, '') === DECLINED_TEST_CARD) { pay.status = 'failed'; return { declined: true }; }
  markOrderPaid(order, pay);
  return { ok: true };
}
// Mobile wallet: the request is sent to the wallet phone; the buyer approves it in the wallet app (simulated).
function confirmWallet(order) {
  const pay = latestPayment(order.id);
  if (order.status !== 'pending_payment' || !pay || pay.method !== 'mobile_wallet' || pay.status !== 'pending') return false;
  markOrderPaid(order, pay);
  return true;
}
// UC-54: a new Fawry code when the 48-hour code expired without payment.
function renewFawryCode(order) {
  const pay = latestPayment(order.id);
  if (order.status !== 'pending_payment' || !pay || !rules.isFawryExpired(pay)) return null;
  pay.status = 'failed';
  const fresh = { id: newId('pay'), order_id: order.id, method: 'fawry', provider: 'fawry', provider_reference: fawryReference(), wallet_phone: null, amount: order.grand_total, status: 'pending', paid_at: null, created_at: now() };
  db.payments.push(fresh);
  return fresh;
}
// UC-42: the Administrator confirms a Fawry payment (pending → succeeded; order becomes paid).
function confirmFawry(paymentId) {
  const pay = db.payments.find((p) => p.id === paymentId);
  if (!pay || pay.method !== 'fawry' || pay.status !== 'pending' || rules.isFawryExpired(pay)) return null;
  const order = db.orders.find((o) => o.id === pay.order_id);
  if (order.status !== 'pending_payment') return null;
  markOrderPaid(order, pay);
  return order;
}

// ---------- order views ----------
function orderView(order) {
  const parcels = db.vendorOrders.filter((v) => v.order_id === order.id).map((vo) => {
    const maker = store.findUserById(vo.maker_id);
    const items = db.orderItems.filter((i) => i.vendor_order_id === vo.id).map((i) => {
      const p = db.products.find((x) => x.id === i.product_id);
      const img = p && (p.media || []).find((m) => m.media_type === 'image');
      const review = db.reviews.find((r) => r.order_item_id === i.id) || null;
      return Object.assign({}, i, { image: img ? img.url : null, product_published: !!p && p.status === 'published', review, can_rate: vo.status === 'delivered' && !review });
    });
    return Object.assign({}, vo, {
      maker_name: maker.full_name, maker_type: db.makerType(vo.maker_id), items,
      can_report_damage: rules.canReportDamage(vo), damage_deadline: rules.damageDeadline(vo),
      payout: db.makerPayouts.find((m) => m.vendor_order_id === vo.id) || null,
    });
  });
  const payment = latestPayment(order.id);
  const promo = order.promo_code_id ? db.promoCodes.find((c) => c.id === order.promo_code_id) : null;
  const buyer = store.findUserById(order.buyer_id);
  return Object.assign({}, order, {
    parcels, payment, promo_code: promo ? promo.code : null, buyer_name: buyer ? buyer.full_name : '',
    shown_status: rules.shownStatus(order, parcels),
    can_cancel: rules.canCancel(order, parcels),
    fees_total: parcels.reduce((s, p) => s + p.service_fee_total, 0),
    maker_total: parcels.reduce((s, p) => s + p.maker_total, 0),
    item_count: parcels.reduce((s, p) => s + p.items.reduce((t, i) => t + i.quantity, 0), 0),
    fawry: payment && payment.method === 'fawry' ? { code: payment.provider_reference, expires_at: rules.fawryExpiresAt(payment), expired: rules.isFawryExpired(payment) } : null,
  });
}
const listBuyerOrders = (buyerId) => db.orders.filter((o) => o.buyer_id === buyerId).sort(byNewest('placed_at')).map(orderView);

// ---------- cancel (UC-55, BR-15, AD-6, SD-6) ----------
function cancelOrder(order, reason) {
  const parcels = db.vendorOrders.filter((v) => v.order_id === order.id);
  if (!rules.canCancel(order, parcels)) return false;
  order.status = 'cancelled';
  order.cancelled_at = now();
  order.cancel_reason = reason || 'Canceled by the buyer before shipping.';
  parcels.forEach((vo) => {
    vo.status = 'cancelled';
    db.orderItems.filter((i) => i.vendor_order_id === vo.id).forEach((i) => {
      const p = db.products.find((x) => x.id === i.product_id);
      if (p) p.stock_quantity += i.quantity;   // return the stock
    });
  });
  db.payments.filter((p) => p.order_id === order.id).forEach((p) => {
    if (p.status === 'succeeded') p.status = 'refunded';   // refunded to the original method
    else if (p.status === 'pending') p.status = 'failed';  // unpaid request closed
  });
  if (order.promo_code_id) {   // the buyer may use the code again
    const code = db.promoCodes.find((c) => c.id === order.promo_code_id);
    if (code && code.used_count > 0) code.used_count -= 1;
    const i = db.promoUses.findIndex((u) => u.order_id === order.id);
    if (i >= 0) db.promoUses.splice(i, 1);
  }
  return true;
}

// ---------- damaged piece (UC-56, BR-16): stored as a Contact Us message for the Aseel team ----------
function reportDamage(order, vendorOrderId, { orderItemId, note, photoUrl, buyer }) {
  const vo = db.vendorOrders.find((v) => v.id === vendorOrderId && v.order_id === order.id);
  if (!vo || !rules.canReportDamage(vo)) return null;
  const item = db.orderItems.find((i) => i.id === orderItemId && i.vendor_order_id === vo.id);
  if (!item) return null;
  const maker = store.findUserById(vo.maker_id);
  const message = 'Damaged piece report — order ' + order.order_number + ', parcel from ' + maker.full_name +
    ' (' + (vo.courier || '') + ' ' + (vo.tracking_number || '') + '), item: ' + item.product_name + '.\n' +
    'Photo: ' + photoUrl + '\n' + 'Buyer\'s note: ' + (note || '—');
  return store.addContactMessage({ user_id: buyer.id, name: buyer.full_name, email: buyer.email || (buyer.phone + '@phone.aseel'), message });
}

// ---------- ratings (UC-51, BR-12) ----------
function rateItem(order, orderItemId, buyerId, rating, comment) {
  const item = db.orderItems.find((i) => i.id === orderItemId);
  if (!item) return { error: 'Item not found.' };
  const vo = db.vendorOrders.find((v) => v.id === item.vendor_order_id);
  if (!vo || vo.order_id !== order.id) return { error: 'Item not found.' };
  if (vo.status !== 'delivered') return { error: 'You can rate a piece after it is delivered.' };
  if (db.reviews.some((r) => r.order_item_id === item.id)) return { error: 'You have already rated this piece.' };
  const r = parseInt(rating, 10);
  if (!(r >= 1 && r <= 5)) return { error: 'Please choose 1 to 5 stars.' };
  const review = { id: newId('r'), order_item_id: item.id, product_id: item.product_id, buyer_id: buyerId, rating: r, comment: String(comment || '').trim().slice(0, 1000) || null, created_at: now() };
  db.reviews.push(review);
  return { review };
}

// ---------- the maker's parcels (UC-18, UC-25, AD-4) ----------
function makerParcels(makerId) {
  return db.vendorOrders.filter((v) => v.maker_id === makerId).map((vo) => {
    const order = db.orders.find((o) => o.id === vo.order_id);
    const items = db.orderItems.filter((i) => i.vendor_order_id === vo.id);
    const buyer = store.findUserById(order.buyer_id);
    return Object.assign({}, vo, {
      order_number: order.order_number, order_status: order.status, placed_at: order.placed_at,
      shipping_method: order.shipping_method, ship_to: order.shipping_address, buyer_name: buyer ? buyer.full_name : '',
      items, payout: db.makerPayouts.find((m) => m.vendor_order_id === vo.id) || null,
      awaiting_payment: order.status === 'pending_payment',
      can_prepare: order.status === 'paid' && vo.status === 'new',
      can_ship: order.status === 'paid' && (vo.status === 'new' || vo.status === 'preparing'),
    });
  }).sort(byNewest('placed_at'));
}
function makerParcel(makerId, voId) { return makerParcels(makerId).find((p) => p.id === voId) || null; }
function markPreparing(makerId, voId) {
  const p = makerParcel(makerId, voId);
  if (!p || !p.can_prepare) return false;
  db.vendorOrders.find((v) => v.id === voId).status = 'preparing';
  return true;
}
function markShipped(makerId, voId, courier, tracking) {
  const p = makerParcel(makerId, voId);
  if (!p || !p.can_ship) return false;
  Object.assign(db.vendorOrders.find((v) => v.id === voId), { status: 'shipped', courier, tracking_number: tracking, shipped_at: now() });
  return true;
}

// ---------- delivery, payouts and the weekly transfer (UC-43 .. UC-45, AD-4, SD-5) ----------
function markDelivered(voId) {
  const vo = db.vendorOrders.find((v) => v.id === voId);
  if (!vo || vo.status !== 'shipped') return null;
  vo.status = 'delivered';
  vo.delivered_at = now();
  markLate(db.fundingInstallments);
  const payout = { id: newId('mp'), maker_id: vo.maker_id, vendor_order_id: vo.id, gross_amount: vo.maker_total, installment_deduction: 0, net_amount: vo.maker_total, paid_at: null, created_at: now() };
  collectDueInstallments(db, payout);
  db.makerPayouts.push(payout);
  return payout;
}
function payoutView(m) {
  const vo = db.vendorOrders.find((v) => v.id === m.vendor_order_id);
  const order = db.orders.find((o) => o.id === vo.order_id);
  const sunday = rules.nextSunday();
  return Object.assign({}, m, {
    order_number: order.order_number, delivered_at: vo.delivered_at, maker_name: store.findUserById(m.maker_id).full_name,
    eligible: !m.paid_at && rules.payoutEligible(vo.delivered_at, sunday),
    payout_date: m.paid_at ? new Date(m.paid_at) : (rules.payoutEligible(vo.delivered_at, sunday) ? sunday : new Date(sunday.getTime() + 7 * 86400000)),
    installments: db.fundingInstallments.filter((i) => i.payout_id === m.id),
  });
}
const listPayouts = (makerId) => db.makerPayouts.filter((m) => !makerId || m.maker_id === makerId).sort(byNewest('created_at')).map(payoutView);
function markPayoutPaid(payoutId) {
  const m = db.makerPayouts.find((x) => x.id === payoutId);
  if (!m || m.paid_at || !payoutView(m).eligible) return null;
  m.paid_at = now();
  return m;
}

// ---------- admin lists ----------
const listAllOrders = () => db.orders.slice().sort(byNewest('placed_at')).map(orderView);
function pendingFawryPayments() {
  return db.payments.filter((p) => p.method === 'fawry' && p.status === 'pending').map((p) => {
    const order = db.orders.find((o) => o.id === p.order_id);
    return Object.assign({}, p, { order_number: order.order_number, buyer_name: store.findUserById(order.buyer_id).full_name, expires_at: rules.fawryExpiresAt(p), expired: rules.isFawryExpired(p) });
  }).sort(byNewest('created_at'));
}

module.exports = {
  DECLINED_TEST_CARD,
  cartLines, cartSummary, setCartQuantity, removeFromCart, findPromo,
  listAddresses, saveAddress, setDefaultAddress,
  placeOrder, latestPayment, findOrderByNumber, buyerOrder, startCardAttempt, payByCard, confirmWallet, renewFawryCode, confirmFawry,
  orderView, listBuyerOrders, cancelOrder, reportDamage, rateItem,
  makerParcels, makerParcel, markPreparing, markShipped,
  markDelivered, listPayouts, markPayoutPaid, listAllOrders, pendingFawryPayments,
};
