// Cart summary, promo codes, addresses, checkout, payments, order tracking, cancellation, damage reports, ratings, the maker's
// parcels, delivery, payouts and the weekly transfer — PostgreSQL (UC-13 .. UC-17, UC-25, UC-42 .. UC-45, UC-50, UC-51, UC-54 .. UC-56).
// Checkout, cancellation and delivery each run in one database transaction (NFR-03).
const crypto = require('crypto');
const sql = require('../lib/sql');
const store = require('./store');
const { orderLine } = require('../lib/pricing');
const rules = require('../lib/order-rules');
const { collectDueInstallments } = require('../lib/funding-rules');

const { isUuid } = store;
const byNewest = (k) => (a, b) => new Date(b[k] || 0) - new Date(a[k] || 0);
const markLate = (q = sql.query) => q("update funding_installments set status = 'late' where status = 'scheduled' and due_date < current_date");

// ---------- promo codes (UC-50, BR-11, BR-18) ----------
const findPromo = (code) => (String(code || '').trim() ? sql.one('select * from promo_codes where code = $1', [String(code).trim()]) : null);
// A code counts as used by the buyer on any order that was not canceled (BR-15 frees it again).
const buyerUsedCodeIds = async (buyerId) => (await sql.query("select distinct promo_code_id from orders where buyer_id = $1 and promo_code_id is not null and status <> 'cancelled'", [buyerId])).map((r) => r.promo_code_id);
// Canceled orders do not count as a "first order" (BR-18).
const buyerHasOrders = async (buyerId) => !!(await sql.one("select 1 as x from orders where buyer_id = $1 and status <> 'cancelled' limit 1", [buyerId]));

// ---------- cart (UC-13) ----------
async function cartLines(buyerId) {
  const rows = await sql.query('select product_id, quantity from cart_items where user_id = $1 order by added_at', [buyerId]);
  const lines = [];
  for (const c of rows) {
    const p = await store.getAnyProduct(c.product_id);
    const available = !!p && p.status === 'published' && p.maker_status === 'active';
    const stock = p ? p.stock_quantity : 0;
    const issue = !available ? 'This piece is no longer available.' : stock < 1 ? 'Sold out.' : c.quantity > stock ? 'Only ' + stock + ' left.' : null;
    lines.push({ product_id: c.product_id, quantity: c.quantity, product: p, available: available && stock > 0, stock, issue, line: p ? orderLine(p.maker_price, p.service_fee_rate, c.quantity) : null });
  }
  return lines;
}

async function setCartQuantity(buyerId, productId, quantity) {
  if (!isUuid(productId)) return null;
  const r = await sql.one(`update cart_items c set quantity = greatest(1, least(greatest(p.stock_quantity, 1), $3::int))
                           from products p where p.id = c.product_id and c.user_id = $1 and c.product_id = $2 returning c.quantity`,
  [buyerId, productId, parseInt(quantity, 10) || 1]);
  return r ? r.quantity : null;
}
const removeFromCart = async (buyerId, productId) => isUuid(productId) && (await sql.query('delete from cart_items where user_id = $1 and product_id = $2 returning product_id', [buyerId, productId])).length > 0;

// Totals of the cart: items (buyer prices) + shipping − discount (BR-04, BR-11).
async function cartSummary(buyerId, { promoCode, shippingMethod } = {}) {
  const lines = await cartLines(buyerId);
  const ok = lines.filter((l) => l.available && !l.issue);
  const itemsTotal = ok.reduce((s, l) => s + l.line.line_buyer_total, 0);
  const feesTotal = ok.reduce((s, l) => s + l.line.line_service_fee, 0);
  const rate = shippingMethod ? await store.shippingRate(shippingMethod) : null;
  const shippingFee = ok.length && rate ? rate.price : 0;
  let promo = null;
  let discount = 0;
  if (promoCode) {
    const code = await findPromo(promoCode);
    const check = rules.checkPromo(code, { itemsTotal, buyerUsedCodeIds: await buyerUsedCodeIds(buyerId), buyerHasOrders: await buyerHasOrders(buyerId) });
    promo = { id: code ? code.id : null, code: code ? code.code : String(promoCode).toUpperCase(), ok: check.ok, reason: check.reason,
      // What the buyer sees next to the code; the admin's description stays internal (Final Design p. 47).
      description: !code ? null : code.percent_off ? Number(code.percent_off) + '% off' : 'EGP ' + Number(code.amount_off).toLocaleString('en-US') + ' off' };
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
const listAddresses = (userId) => sql.query('select * from addresses where user_id = $1 order by is_default desc, created_at', [userId]);
async function saveAddress(userId, a, makeDefault) {
  return sql.tx(async (q) => {
    let [row] = await q('select * from addresses where user_id = $1 and street = $2 and city = $3 and governorate = $4 and phone = $5', [userId, a.street, a.city, a.governorate, a.phone]);
    if (!row) [row] = await q('insert into addresses (user_id, full_name, phone, street, city, governorate) values ($1, $2, $3, $4, $5, $6) returning *', [userId, a.full_name, a.phone, a.street, a.city, a.governorate]);
    const [{ n }] = await q('select count(*) as n from addresses where user_id = $1', [userId]);
    if (makeDefault || Number(n) === 1) await q('update addresses set is_default = (id = $2) where user_id = $1', [userId, row.id]);
    return row;
  });
}

// ---------- checkout (UC-14 .. UC-16, AD-3, SD-3) ----------
const fawryReference = () => String(crypto.randomInt(10000000000, 99999999999));
const paymobReference = () => 'PMB-' + crypto.randomBytes(5).toString('hex').toUpperCase();

class CheckoutError extends Error {}
const PROVIDER = { card: 'paymob', mobile_wallet: 'paymob', fawry: 'fawry', cod: 'courier' };
const COD_ONE_MAKER = 'Cash on delivery is available when all pieces come from one maker. Choose another way to pay, or order from each maker separately.';

async function placeOrder(buyerId, { address, shippingMethod, paymentMethod, walletPhone, promoCode }) {
  const summary = await cartSummary(buyerId, { promoCode, shippingMethod });
  if (!summary.lines.length) return { error: 'Your cart is empty.' };
  const short = summary.lines.find((l) => l.issue);
  if (short) return { error: '“' + (short.product ? short.product.name : 'A piece') + '”: ' + short.issue + ' Please update your cart.' };
  if (promoCode && summary.promo && !summary.promo.ok) return { error: summary.promo.reason };
  try {
    const order = await sql.tx(async (q) => {
      // Lock the products and check stock again inside the transaction.
      const ids = summary.lines.map((l) => l.product_id);
      const locked = await q('select id, name, stock_quantity, maker_id, maker_price, service_fee_rate from products where id = any($1::uuid[]) for update', [ids]);
      for (const l of summary.lines) {
        const p = locked.find((x) => x.id === l.product_id);
        if (!p || p.stock_quantity < l.quantity) throw new CheckoutError('Only ' + (p ? p.stock_quantity : 0) + ' left of “' + l.product.name + '”. Please update your cart.');
      }
      // Cash on delivery: one courier collects the cash, so the pieces must come from one maker (one parcel).
      if (paymentMethod === 'cod' && new Set(locked.map((p) => p.maker_id)).size > 1) throw new CheckoutError(COD_ONE_MAKER);
      const [{ max }] = await q("select coalesce(max(substring(order_number from 4)::int), 10000) as max from orders where order_number ~ '^AS-[0-9]+$'");
      const promoOk = summary.promo && summary.promo.ok && summary.discount > 0;
      const [o] = await q(`insert into orders (order_number, buyer_id, shipping_address, shipping_method, shipping_fee, promo_code_id, discount_amount)
                           values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      ['AS-' + (Number(max) + 1), buyerId, JSON.stringify(address), shippingMethod, summary.shippingFee, promoOk ? summary.promo.id : null, promoOk ? summary.discount : 0]);
      // One parcel (vendor order) per maker, with a snapshot of the name, maker price and fee rate (BR-03, BR-04, BR-22).
      const makers = [...new Set(locked.map((p) => p.maker_id))];
      for (const makerId of makers) {
        const [vo] = await q('insert into vendor_orders (order_id, maker_id) values ($1, $2) returning id', [o.id, makerId]);
        for (const l of summary.lines.filter((x) => locked.find((p) => p.id === x.product_id).maker_id === makerId)) {
          const p = locked.find((x) => x.id === l.product_id);
          await q('insert into order_items (vendor_order_id, product_id, product_name, quantity, unit_maker_price, service_fee_rate) values ($1, $2, $3, $4, $5, $6)',
            [vo.id, p.id, p.name, l.quantity, p.maker_price, p.service_fee_rate]);
          await q('update products set stock_quantity = stock_quantity - $2 where id = $1', [p.id, l.quantity]);
        }
      }
      const [tot] = await q('update orders set items_total = (select coalesce(sum(buyer_total), 0) from vendor_orders where order_id = $1) where id = $1 returning *', [o.id]);
      if (promoOk) await q('update promo_codes set used_count = used_count + 1 where id = $1', [summary.promo.id]);
      await q(`insert into payments (order_id, method, provider, provider_reference, wallet_phone, amount) values ($1, $2, $3, $4, $5, $6)`,
        [o.id, paymentMethod, PROVIDER[paymentMethod], paymentMethod === 'fawry' ? fawryReference() : paymentMethod === 'cod' ? null : paymobReference(),
          paymentMethod === 'mobile_wallet' ? store.normPhone(walletPhone) : null, tot.grand_total]);   // BR-10: only the wallet phone is stored
      await q('delete from cart_items where user_id = $1', [buyerId]);
      return tot;
    });
    return { order };
  } catch (e) {
    if (e instanceof CheckoutError) return { error: e.message };
    throw e;
  }
}

// ---------- payments ----------
const latestPayment = (orderId, q) => (q ? q('select * from payments where order_id = $1 order by created_at desc, ctid desc limit 1', [orderId]).then((r) => r[0] || null)
  : sql.one('select * from payments where order_id = $1 order by created_at desc, ctid desc limit 1', [orderId]));
const findOrderByNumber = (number) => sql.one('select * from orders where order_number = $1', [String(number || '')]);
async function buyerOrder(buyerId, number) { const o = await findOrderByNumber(number); return o && o.buyer_id === buyerId ? o : null; }
const markOrderPaid = async (q, orderId, paymentId) => {
  await q("update payments set status = 'succeeded', paid_at = now() where id = $1", [paymentId]);
  await q("update orders set status = 'paid' where id = $1", [orderId]);
};

// Card: a new attempt is started on the secure card page (UC-16). A declined card leaves the order awaiting payment.
async function startCardAttempt(order, q0) {
  const run = async (q) => {
    const [o] = await q('select * from orders where id = $1', [order.id]);
    if (o.status !== 'pending_payment') return null;
    const last = await latestPayment(o.id, q);
    if (last && last.method === 'card' && last.status === 'pending') return last;
    if (last && last.status === 'pending') await q("update payments set status = 'failed' where id = $1", [last.id]);   // close an open wallet / Fawry request
    const [pay] = await q("insert into payments (order_id, method, provider, provider_reference, amount, created_at) values ($1, 'card', 'paymob', $2, $3, clock_timestamp()) returning *", [o.id, paymobReference(), o.grand_total]);
    return pay;
  };
  return q0 ? run(q0) : sql.tx(run);
}
// The card details are checked by the (simulated) gateway and never stored (BR-10). Test card 4000 0000 0000 0002 is declined.
const DECLINED_TEST_CARD = '4000000000000002';
async function payByCard(order, cardNumber) {
  return sql.tx(async (q) => {
    const pay = await startCardAttempt(order, q);
    if (!pay) return { error: 'This order does not need a payment.' };
    if (String(cardNumber).replace(/\D/g, '') === DECLINED_TEST_CARD) { await q("update payments set status = 'failed' where id = $1", [pay.id]); return { declined: true }; }
    await markOrderPaid(q, order.id, pay.id);
    return { ok: true };
  });
}
// Mobile wallet: the request is sent to the wallet phone; the buyer approves it in the wallet app (simulated).
async function confirmWallet(order) {
  return sql.tx(async (q) => {
    const pay = await latestPayment(order.id, q);
    const [o] = await q('select status from orders where id = $1', [order.id]);
    if (o.status !== 'pending_payment' || !pay || pay.method !== 'mobile_wallet' || pay.status !== 'pending') return false;
    await markOrderPaid(q, order.id, pay.id);
    return true;
  });
}
// UC-54: a new Fawry code when the 48-hour code expired without payment.
async function renewFawryCode(order) {
  return sql.tx(async (q) => {
    const pay = await latestPayment(order.id, q);
    const [o] = await q('select * from orders where id = $1', [order.id]);
    if (o.status !== 'pending_payment' || !pay || !rules.isFawryExpired(pay)) return null;
    await q("update payments set status = 'failed' where id = $1", [pay.id]);
    const [fresh] = await q("insert into payments (order_id, method, provider, provider_reference, amount, created_at) values ($1, 'fawry', 'fawry', $2, $3, clock_timestamp()) returning *", [o.id, fawryReference(), o.grand_total]);
    return fresh;
  });
}
// UC-42: the Administrator confirms a Fawry payment (pending → succeeded; the order becomes paid).
async function confirmFawry(paymentId) {
  if (!isUuid(paymentId)) return null;
  return sql.tx(async (q) => {
    const [pay] = await q('select * from payments where id = $1 for update', [paymentId]);
    if (!pay || pay.method !== 'fawry' || pay.status !== 'pending' || rules.isFawryExpired(pay)) return null;
    const [o] = await q('select * from orders where id = $1', [pay.order_id]);
    if (o.status !== 'pending_payment') return null;
    await markOrderPaid(q, o.id, pay.id);
    return o;
  });
}

// ---------- order views ----------
async function orderView(order) {
  const vos = await sql.query(`select vo.*, u.full_name as maker_name, mp.maker_type from vendor_orders vo join users u on u.id = vo.maker_id
                               join maker_profiles mp on mp.user_id = vo.maker_id where vo.order_id = $1 order by u.full_name`, [order.id]);
  const items = await sql.query(`select oi.*, p.status as product_status,
                                   (select m.url from product_media m where m.product_id = oi.product_id and m.media_type = 'image' order by m.sort_order limit 1) as image,
                                   (select row_to_json(r) from product_reviews r where r.order_item_id = oi.id) as review
                                 from order_items oi left join products p on p.id = oi.product_id
                                 where oi.vendor_order_id = any($1::uuid[]) order by oi.product_name`, [vos.map((v) => v.id)]);
  const payouts = await sql.query('select * from maker_payouts where vendor_order_id = any($1::uuid[])', [vos.map((v) => v.id)]);
  const payment = await latestPayment(order.id);
  const parcels = vos.map((vo) => Object.assign(vo, {
    items: items.filter((i) => i.vendor_order_id === vo.id).map((i) => Object.assign(i, { product_published: i.product_status === 'published', can_rate: vo.status === 'delivered' && !i.review })),
    can_report_damage: rules.canReportDamage(vo), damage_deadline: rules.damageDeadline(vo),
    payout: payouts.find((m) => m.vendor_order_id === vo.id) || null,
  }));
  const promo = order.promo_code_id ? await sql.one('select code from promo_codes where id = $1', [order.promo_code_id]) : null;
  const buyer = await sql.one('select full_name from users where id = $1', [order.buyer_id]);
  return Object.assign({}, order, {
    parcels, payment, promo_code: promo ? promo.code : null, buyer_name: buyer ? buyer.full_name : '',
    shown_status: rules.shownStatus(order, parcels, payment && payment.method),
    cod: !!payment && payment.method === 'cod',
    can_cancel: rules.canCancel(order, parcels),
    fees_total: parcels.reduce((s, p) => s + p.service_fee_total, 0),
    maker_total: parcels.reduce((s, p) => s + p.maker_total, 0),
    item_count: parcels.reduce((s, p) => s + p.items.reduce((t, i) => t + i.quantity, 0), 0),
    fawry: payment && payment.method === 'fawry' ? { code: payment.provider_reference, expires_at: rules.fawryExpiresAt(payment), expired: rules.isFawryExpired(payment) } : null,
  });
}
async function listBuyerOrders(buyerId) {
  const rows = await sql.query('select * from orders where buyer_id = $1 order by placed_at desc', [buyerId]);
  const out = [];
  for (const o of rows) out.push(await orderView(o));
  return out;
}

// ---------- cancel (UC-55, BR-15, AD-6, SD-6) ----------
async function cancelOrder(order, reason) {
  return sql.tx(async (q) => {
    const [o] = await q('select * from orders where id = $1 for update', [order.id]);
    const parcels = await q('select * from vendor_orders where order_id = $1', [o.id]);
    if (!rules.canCancel(o, parcels)) return false;
    await q("update orders set status = 'cancelled', cancelled_at = now(), cancel_reason = $2 where id = $1", [o.id, reason || 'Canceled by the buyer before shipping.']);
    await q("update vendor_orders set status = 'cancelled' where order_id = $1", [o.id]);
    await q(`update products p set stock_quantity = p.stock_quantity + x.qty
             from (select oi.product_id, sum(oi.quantity) as qty from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id where vo.order_id = $1 group by oi.product_id) x
             where p.id = x.product_id`, [o.id]);   // return the stock
    await q("update payments set status = case when status = 'succeeded' then 'refunded'::payment_status else 'failed'::payment_status end where order_id = $1 and status in ('succeeded', 'pending')", [o.id]);
    if (o.promo_code_id) await q('update promo_codes set used_count = greatest(used_count - 1, 0) where id = $1', [o.promo_code_id]);   // the buyer may use it again
    return true;
  });
}

// ---------- damaged piece (UC-56, BR-16): stored as a Contact Us message for the Aseel team ----------
async function reportDamage(order, vendorOrderId, { orderItemId, note, photoUrl, buyer }) {
  if (!isUuid(vendorOrderId) || !isUuid(orderItemId)) return null;
  const vo = await sql.one('select vo.*, u.full_name as maker_name from vendor_orders vo join users u on u.id = vo.maker_id where vo.id = $1 and vo.order_id = $2', [vendorOrderId, order.id]);
  if (!vo || !rules.canReportDamage(vo)) return null;
  const item = await sql.one('select * from order_items where id = $1 and vendor_order_id = $2', [orderItemId, vo.id]);
  if (!item) return null;
  const message = 'Damaged piece report — order ' + order.order_number + ', parcel from ' + vo.maker_name +
    ' (' + (vo.courier || '') + ' ' + (vo.tracking_number || '') + '), item: ' + item.product_name + '.\n' +
    'Photo: ' + photoUrl + '\n' + "Buyer's note: " + (note || '—');
  return store.addContactMessage({ user_id: buyer.id, name: buyer.full_name, email: buyer.email || (buyer.phone + '@phone.aseel'), message });
}

// ---------- ratings (UC-51, BR-12) ----------
async function rateItem(order, orderItemId, buyerId, rating, comment) {
  if (!isUuid(orderItemId)) return { error: 'Item not found.' };
  const item = await sql.one('select oi.*, vo.status as parcel_status, vo.order_id from order_items oi join vendor_orders vo on vo.id = oi.vendor_order_id where oi.id = $1', [orderItemId]);
  if (!item || item.order_id !== order.id) return { error: 'Item not found.' };
  if (item.parcel_status !== 'delivered') return { error: 'You can rate a piece after it is delivered.' };
  if (await sql.one('select 1 as x from product_reviews where order_item_id = $1', [item.id])) return { error: 'You have already rated this piece.' };
  const r = parseInt(rating, 10);
  if (!(r >= 1 && r <= 5)) return { error: 'Please choose 1 to 5 stars.' };
  const review = await sql.one('insert into product_reviews (order_item_id, product_id, buyer_id, rating, comment) values ($1, $2, $3, $4, $5) on conflict (order_item_id) do nothing returning *',
    [item.id, item.product_id, buyerId, r, String(comment || '').trim().slice(0, 1000) || null]);
  return review ? { review } : { error: 'You have already rated this piece.' };
}

// ---------- the maker's parcels (UC-18, UC-25, AD-4) ----------
async function makerParcels(makerId) {
  const vos = await sql.query(`select vo.*, o.order_number, o.status as order_status, o.placed_at, o.shipping_method, o.shipping_address as ship_to, u.full_name as buyer_name,
                                 (select p.method from payments p where p.order_id = o.id order by p.created_at desc limit 1) as payment_method
                               from vendor_orders vo join orders o on o.id = vo.order_id join users u on u.id = o.buyer_id
                               where vo.maker_id = $1 order by o.placed_at desc`, [makerId]);
  const ids = vos.map((v) => v.id);
  const items = await sql.query(`select oi.*, (select m.url from product_media m where m.product_id = oi.product_id and m.media_type = 'image' order by m.sort_order limit 1) as image
                                 from order_items oi where oi.vendor_order_id = any($1::uuid[]) order by oi.product_name`, [ids]);
  const payouts = await sql.query('select * from maker_payouts where vendor_order_id = any($1::uuid[])', [ids]);
  return vos.map((vo) => Object.assign(vo, {
    items: items.filter((i) => i.vendor_order_id === vo.id),
    payout: payouts.find((m) => m.vendor_order_id === vo.id) || null,
    awaiting_payment: vo.order_status === 'pending_payment' && vo.payment_method !== 'cod',
    cod: vo.payment_method === 'cod',
    can_prepare: goAhead(vo) && vo.status === 'new',
    can_ship: goAhead(vo) && (vo.status === 'new' || vo.status === 'preparing'),
  }));
}
// The maker may go ahead when the order is paid, or when it is cash on delivery (paid to the courier later).
function goAhead(vo) { return vo.order_status === 'paid' || (vo.order_status === 'pending_payment' && vo.payment_method === 'cod'); }
async function makerParcel(makerId, voId) { return isUuid(voId) ? (await makerParcels(makerId)).find((p) => p.id === voId) || null : null; }
async function markPreparing(makerId, voId) {
  const p = await makerParcel(makerId, voId);
  if (!p || !p.can_prepare) return false;
  await sql.query("update vendor_orders set status = 'preparing' where id = $1", [voId]);
  return true;
}
async function markShipped(makerId, voId, courier, tracking) {
  const p = await makerParcel(makerId, voId);
  if (!p || !p.can_ship) return false;
  await sql.query("update vendor_orders set status = 'shipped', courier = $2, tracking_number = $3, shipped_at = now() where id = $1", [voId, courier, tracking]);
  return true;
}

// ---------- delivery, payouts and the weekly transfer (UC-43 .. UC-45, AD-4, SD-5) ----------
// One transaction: parcel delivered → overdue installments late → payout created → due installments collected (whole only, BR-06).
async function markDelivered(voId) {
  if (!isUuid(voId)) return null;
  return sql.tx(async (q) => {
    const [vo] = await q("update vendor_orders set status = 'delivered', delivered_at = now() where id = $1 and status = 'shipped' returning *", [voId]);
    if (!vo) return null;
    // Cash on delivery: the courier hands over the parcel and collects the cash at the same moment.
    const [o] = await q('select * from orders where id = $1', [vo.order_id]);
    const pay = await latestPayment(o.id, q);
    const codCollected = o.status === 'pending_payment' && pay && pay.method === 'cod' && pay.status === 'pending' ? Number(pay.amount) : 0;
    if (codCollected) await markOrderPaid(q, o.id, pay.id);
    await markLate(q);
    const [payout] = await q('insert into maker_payouts (maker_id, vendor_order_id, gross_amount) values ($1, $2, $3) returning *', [vo.maker_id, vo.id, vo.maker_total]);
    const fundingRequests = await q("select id, maker_id, status from funding_requests where maker_id = $1 and status = 'repaying'", [vo.maker_id]);
    const fundingInstallments = await q('select * from funding_installments where request_id = any($1::uuid[])', [fundingRequests.map((r) => r.id)]);
    const before = JSON.stringify(fundingInstallments);
    const tables = { fundingRequests, fundingInstallments };
    collectDueInstallments(tables, payout);
    if (JSON.stringify(fundingInstallments) !== before) {
      for (const i of fundingInstallments.filter((x) => x.payout_id === payout.id)) {
        await q("update funding_installments set status = 'paid', paid_at = now(), payout_id = $2 where id = $1", [i.id, payout.id]);
      }
      for (const r of fundingRequests.filter((x) => x.status === 'repaid')) await q("update funding_requests set status = 'repaid' where id = $1", [r.id]);
    }
    const [saved] = await q('update maker_payouts set installment_deduction = $2 where id = $1 returning *', [payout.id, payout.installment_deduction]);
    return Object.assign(saved, { cod_collected: codCollected });
  });
}

// Cash on delivery refused at the door: the order is canceled, the parcel goes back to the maker and the stock returns.
async function refuseCod(voId) {
  if (!isUuid(voId)) return null;
  return sql.tx(async (q) => {
    const [vo] = await q("select * from vendor_orders where id = $1 and status = 'shipped' for update", [voId]);
    if (!vo) return null;
    const [o] = await q('select * from orders where id = $1 for update', [vo.order_id]);
    const pay = await latestPayment(o.id, q);
    if (o.status !== 'pending_payment' || !pay || pay.method !== 'cod') return null;
    await q("update orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'The buyer refused the parcel on delivery (cash on delivery).' where id = $1", [o.id]);
    await q("update vendor_orders set status = 'returned' where id = $1", [vo.id]);
    await q('update products p set stock_quantity = p.stock_quantity + oi.quantity from order_items oi where oi.vendor_order_id = $1 and p.id = oi.product_id', [vo.id]);
    await q("update payments set status = 'failed' where id = $1", [pay.id]);
    if (o.promo_code_id) await q('update promo_codes set used_count = greatest(used_count - 1, 0) where id = $1', [o.promo_code_id]);
    return o;
  });
}

async function listPayouts(makerId) {
  const rows = await sql.query(`select m.*, vo.delivered_at, o.order_number, u.full_name as maker_name,
                                  (select coalesce(json_agg(row_to_json(i) order by i.installment_no), '[]'::json) from funding_installments i where i.payout_id = m.id) as installments
                                from maker_payouts m join vendor_orders vo on vo.id = m.vendor_order_id join orders o on o.id = vo.order_id join users u on u.id = m.maker_id
                                where ($1::uuid is null or m.maker_id = $1) order by vo.delivered_at desc`, [makerId || null]);
  const sunday = rules.nextSunday();
  return rows.map((m) => Object.assign(m, {
    eligible: !m.paid_at && rules.payoutEligible(m.delivered_at, sunday),
    payout_date: m.paid_at ? new Date(m.paid_at) : (rules.payoutEligible(m.delivered_at, sunday) ? sunday : new Date(sunday.getTime() + 7 * 86400000)),
  }));
}
async function markPayoutPaid(payoutId) {
  if (!isUuid(payoutId)) return null;
  const m = (await listPayouts()).find((x) => x.id === payoutId);
  if (!m || !m.eligible) return null;
  return sql.one('update maker_payouts set paid_at = now() where id = $1 and paid_at is null returning *', [payoutId]);
}

// ---------- admin lists ----------
async function listAllOrders() {
  const rows = await sql.query('select * from orders order by placed_at desc');
  const out = [];
  for (const o of rows) out.push(await orderView(o));
  return out;
}
async function pendingFawryPayments() {
  const rows = await sql.query(`select p.*, o.order_number, u.full_name as buyer_name from payments p join orders o on o.id = p.order_id join users u on u.id = o.buyer_id
                                where p.method = 'fawry' and p.status = 'pending' order by p.created_at desc`);
  return rows.map((p) => Object.assign(p, { expires_at: rules.fawryExpiresAt(p), expired: rules.isFawryExpired(p) }));
}

module.exports = {
  refuseCod, COD_ONE_MAKER,
  DECLINED_TEST_CARD, markLate, byNewest,
  cartLines, cartSummary, setCartQuantity, removeFromCart, findPromo,
  listAddresses, saveAddress,
  placeOrder, latestPayment, findOrderByNumber, buyerOrder, startCardAttempt, payByCard, confirmWallet, renewFawryCode, confirmFawry,
  orderView, listBuyerOrders, cancelOrder, reportDamage, rateItem,
  makerParcels, makerParcel, markPreparing, markShipped,
  markDelivered, listPayouts, markPayoutPaid, listAllOrders, pendingFawryPayments,
};
