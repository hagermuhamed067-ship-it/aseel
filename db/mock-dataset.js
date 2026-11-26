// Builds the complete demo dataset (every table) from the mock files in data/mock, applying the same rules as the app:
// price + fee snapshots (BR-03), parcel totals, promo discounts (BR-11), installment schedules (BR-05) and the
// installments collected from payouts on delivery (BR-06). db/seed.js writes it into the database.
// Ids here are readable mock ids ("u-salma", "qena-clay-water-jug"); the seed turns each one into a stable uuid.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { feeRateFor, orderLine } = require('../lib/pricing');
const { buildInstallments, markLate, collectDueInstallments } = require('../lib/funding-rules');
const { promoDiscount } = require('../lib/order-rules');

const M = (f) => require('../data/mock/' + f);
const clone = (o) => JSON.parse(JSON.stringify(o));
const newId = (prefix) => prefix + '-' + crypto.randomUUID();
const ago = (t) => (t ? new Date(Date.now() - ((t.days || 0) * 86400000) - ((t.hours || 0) * 3600000)).toISOString() : null);

function buildDataset() {
  const mockUsers = M('users');
  const d = {
    users: clone(mockUsers.users),
    makerProfiles: clone(mockUsers.makerProfiles),
    funderProfiles: clone(mockUsers.funderProfiles),
    accessibilitySettings: clone(mockUsers.accessibilitySettings),
    categories: clone(M('categories')),
    products: clone(M('products')),
    reviews: [],
    shippingRates: clone(M('shipping-rates')),
    addresses: clone(M('addresses')),
    promoCodes: clone(M('promo-codes')),
    contactMessages: clone(M('contact-messages')),
    favorites: [],
    cartItems: [],
    orders: [],
    vendorOrders: [],
    orderItems: [],
    payments: [],
    makerPayouts: [],
    fundingRequests: [],
    fundingDocuments: [],
    fundingInstallments: [],
    lessons: [],
    lessonProgress: [],
  };

  // Passwords: demo accounts share the test password; only its bcrypt hash is stored (NFR-02).
  const demoHash = bcrypt.hashSync(mockUsers.DEMO_PASSWORD, 10);
  d.users.forEach((u) => { u.password_hash = demoHash; });
  const makerType = (makerId) => d.makerProfiles.find((m) => m.user_id === makerId).maker_type;
  const productMedia = [];
  d.products.forEach((p) => (p.media || []).forEach((m) => productMedia.push(Object.assign({ id: newId('pm'), product_id: p.id }, m))));
  d.productMedia = productMedia;

  // Favorites and the cart of the demo buyer.
  [['u-salma', 'ruby-bokhara-rug-120-x-180-cm'], ['u-salma', 'nile-wave-vase-pair'], ['u-salma', 'turned-teak-vases-set-of-3'], ['u-salma', 'baroque-pearl-drop-earrings']]
    .forEach(([user_id, product_id]) => d.favorites.push({ user_id, product_id, created_at: ago({ days: 5 }) }));
  [['u-salma', 'qena-clay-water-jug', 1], ['u-salma', 'embroidered-diamond-cushion-cover', 1], ['u-salma', 'heart-cutting-board', 2]]
    .forEach(([user_id, product_id, quantity]) => d.cartItems.push({ user_id, product_id, quantity, added_at: ago({ hours: 2 }) }));

  // Funding requests, documents and installments.
  M('funding').requests.forEach((spec) => {
    const r = {
      id: spec.id, request_number: spec.request_number, maker_id: spec.maker_id, funder_id: spec.funder_id,
      purpose: spec.purpose, description: spec.description, voice_note_url: spec.voice_note_url,
      amount: spec.amount, repayment_months: spec.repayment_months, return_rate: 0.10,
      cost_breakdown: spec.cost_breakdown, monthly_sales_now: spec.monthly_sales_now, monthly_sales_expected: spec.monthly_sales_expected,
      expected_margin: spec.expected_margin, status: spec.status, decision_note: spec.decision_note, maker_reply: spec.maker_reply,
      submitted_at: ago(spec.submitted), decided_at: ago(spec.decided), disbursed_at: ago(spec.disbursed), created_at: ago(spec.submitted),
    };
    d.fundingRequests.push(r);
    (spec.documents || []).forEach((doc) => d.fundingDocuments.push({ id: newId('fd'), request_id: r.id, file_url: doc.file_url, file_name: doc.file_name, uploaded_at: r.submitted_at }));
    if (r.disbursed_at) {
      const rows = buildInstallments(r, new Date(r.disbursed_at), newId);
      rows.slice(0, spec.paid_installments || 0).forEach((i) => { i.status = 'paid'; i.paid_at = new Date(i.due_date + 'T09:00:00Z').toISOString(); });
      d.fundingInstallments.push(...rows);
    }
  });

  // Orders: the mock specs plus one delivered order behind every historical review (a rating needs a delivered item, BR-12).
  const specs = clone(M('orders'));
  const REVIEW_COMMENTS = ['Beautiful work, even better in person.', 'Carefully packed and arrived on time.', 'You can feel the hands that made it.',
    'Exactly as described. Will order again.', 'A lovely gift — the story card was a nice touch.', 'Great quality for the price.'];
  const reviewSpecs = [];
  M('reviews').forEach((rv, k) => {
    const p = d.products.find((x) => x.id === rv.product_id);
    const age = Math.round((Date.now() - new Date(rv.created_at).getTime()) / 86400000) + 6;
    const buyer = k % 2 === 0 ? 'u-laila' : 'u-salma';
    specs.push({
      order_number: 'AS-0' + (9000 + k * 7), buyer_id: buyer, address_id: buyer === 'u-salma' ? 'ad-salma' : 'ad-laila',
      placed: { days: age, hours: -k / 60 }, shipping_method: 'standard', status: 'paid',
      payment: { method: 'card', provider: 'paymob', reference: 'PMB-H' + (9000 + k * 7), status: 'succeeded' },
      parcels: [{ maker_id: p.maker_id, status: 'delivered', courier: 'Bosta', tracking: 'BO-5' + (9000 + k * 7), shipped: { days: age - 1 }, delivered: { days: age - 4 }, payout_paid: { days: Math.max(0, age - 8) }, items: [[p.id, 1]] }],
    });
    reviewSpecs.push({ order_number: 'AS-0' + (9000 + k * 7), product_id: p.id, buyer_id: buyer, rating: rv.rating, comment: REVIEW_COMMENTS[(k + 1) % REVIEW_COMMENTS.length], created_at: rv.created_at });
  });

  const deliveries = [];
  specs.forEach((spec) => {
    const address = d.addresses.find((a) => a.id === spec.address_id);
    const order = {
      id: newId('o'), order_number: spec.order_number, buyer_id: spec.buyer_id,
      shipping_address: { full_name: address.full_name, phone: address.phone, street: address.street, city: address.city, governorate: address.governorate },
      shipping_method: spec.shipping_method, items_total: 0, shipping_fee: d.shippingRates.find((s) => s.method === spec.shipping_method).price,
      promo_code_id: null, discount_amount: 0, status: spec.status, placed_at: ago(spec.placed),
      cancelled_at: ago(spec.cancelled), cancel_reason: spec.cancel_reason || null,
    };
    let feesTotal = 0;
    spec.parcels.forEach((ps) => {
      const vo = {
        id: newId('vo'), order_id: order.id, maker_id: ps.maker_id, status: ps.status, maker_total: 0, service_fee_total: 0, buyer_total: 0,
        courier: ps.courier || null, tracking_number: ps.tracking || null, shipped_at: ago(ps.shipped), delivered_at: ago(ps.delivered),
      };
      ps.items.forEach(([productId, qty]) => {
        const p = d.products.find((x) => x.id === productId);
        const rate = feeRateFor(makerType(p.maker_id));
        const line = orderLine(p.maker_price, rate, qty);
        d.orderItems.push({ id: newId('oi'), vendor_order_id: vo.id, product_id: p.id, product_name: p.name, quantity: qty, unit_maker_price: p.maker_price, service_fee_rate: rate, _order_number: order.order_number });
        vo.maker_total += line.line_maker_total;
        vo.service_fee_total += line.line_service_fee;
        vo.buyer_total += line.line_buyer_total;
      });
      order.items_total += vo.buyer_total;
      feesTotal += vo.service_fee_total;
      d.vendorOrders.push(vo);
      if (vo.status === 'delivered') deliveries.push({ vo, paidAt: ago(ps.payout_paid) });
    });
    if (spec.promo) {
      const code = d.promoCodes.find((c) => c.code === spec.promo);
      order.promo_code_id = code.id;
      order.discount_amount = promoDiscount(code, order.items_total, feesTotal);
    }
    const total = order.items_total + order.shipping_fee - order.discount_amount;
    d.orders.push(order);
    const pay = spec.payment;
    d.payments.push({
      id: newId('pay'), order_id: order.id, method: pay.method, provider: pay.provider, provider_reference: pay.reference,
      wallet_phone: pay.wallet_phone || null, amount: total, status: pay.status,
      paid_at: pay.status === 'succeeded' || pay.status === 'refunded' ? order.placed_at : null, created_at: order.placed_at,
    });
  });

  // Payouts in delivery order, so installment collection replays exactly as it would have happened (UC-44).
  deliveries.sort((a, b) => new Date(a.vo.delivered_at) - new Date(b.vo.delivered_at)).forEach(({ vo, paidAt }) => {
    const payout = { id: newId('mp'), maker_id: vo.maker_id, vendor_order_id: vo.id, gross_amount: vo.maker_total, installment_deduction: 0, paid_at: paidAt };
    collectDueInstallments(d, payout, new Date(vo.delivered_at));
    delete payout.net_amount;   // computed by the database
    d.makerPayouts.push(payout);
  });
  markLate(d.fundingInstallments);

  reviewSpecs.forEach((rs) => {
    const item = d.orderItems.find((i) => i._order_number === rs.order_number);
    d.reviews.push({ id: newId('r'), order_item_id: item.id, product_id: rs.product_id, buyer_id: rs.buyer_id, rating: rs.rating, comment: rs.comment, created_at: rs.created_at });
  });
  d.orderItems.forEach((i) => { delete i._order_number; });

  // Incubator lessons and progress.
  const mockLessons = M('lessons');
  mockLessons.lessons.forEach((l) => {
    const row = Object.assign({}, l, { author_id: 'u-admin', published_at: ago(l.published), created_at: ago(l.published) || ago({ days: 2 }) });
    delete row.published;
    d.lessons.push(row);
  });
  mockLessons.progress.forEach(([user_id, lesson_id, pct, doneDays]) => d.lessonProgress.push({
    user_id, lesson_id, progress_pct: pct, completed_at: doneDays ? ago({ days: doneDays }) : null, updated_at: ago({ days: doneDays || 1 }),
  }));

  return d;
}

module.exports = { buildDataset };
