// In-memory "database": every table, built once at start-up from the mock data in data/mock.
// The data modules (store.js, orders.js, funding.js, lessons.js, admin.js) read and write these arrays.
// Replacing the mock data with PostgreSQL means re-implementing those modules; the routes and views stay the same.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { priceBreakdown, feeRateFor, orderLine } = require('../lib/pricing');
const { buildInstallments, markLate, collectDueInstallments } = require('../lib/funding-rules');
const { promoDiscount } = require('../lib/order-rules');

const mockUsers = require('./mock/users');
const clone = (o) => JSON.parse(JSON.stringify(o));
const newId = (prefix) => prefix + '-' + crypto.randomUUID();
const ago = (t) => (t ? new Date(Date.now() - ((t.days || 0) * 86400000) - ((t.hours || 0) * 3600000)).toISOString() : null);

const db = {
  users: clone(mockUsers.users),
  makerProfiles: clone(mockUsers.makerProfiles),
  funderProfiles: clone(mockUsers.funderProfiles),
  accessibilitySettings: clone(mockUsers.accessibilitySettings),
  defaultAccessibility: clone(mockUsers.defaultAccessibility),
  categories: clone(require('./mock/categories')).sort((a, b) => a.sort_order - b.sort_order),
  products: clone(require('./mock/products')),
  reviews: clone(require('./mock/reviews')),
  shippingRates: clone(require('./mock/shipping-rates')).sort((a, b) => a.price - b.price),
  exhibitions: clone(require('./mock/exhibitions')),
  addresses: clone(require('./mock/addresses')),
  promoCodes: clone(require('./mock/promo-codes')),
  contactMessages: clone(require('./mock/contact-messages')),
  passwordResets: [],
  favorites: [],
  cartItems: [],
  promoUses: [],          // { promo_code_id, buyer_id, order_id } — kept on orders.promo_code_id; this index speeds up BR-18 checks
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
  newId,
};

// Passwords: demo accounts share the test password; only its bcrypt hash is kept (NFR-02).
const demoHash = bcrypt.hashSync(mockUsers.DEMO_PASSWORD, 10);
db.users.forEach((u) => { u.password_hash = demoHash; });

const makerType = (makerId) => db.makerProfiles.find((m) => m.user_id === makerId).maker_type;

// ---------- seed favorites and the cart of the demo buyer ----------
[['u-salma', 'ruby-bokhara-rug-120-x-180-cm'], ['u-salma', 'nile-wave-vase-pair'], ['u-salma', 'turned-teak-vases-set-of-3'], ['u-salma', 'baroque-pearl-drop-earrings']]
  .forEach(([user_id, product_id]) => db.favorites.push({ user_id, product_id, created_at: ago({ days: 5 }) }));
[['u-salma', 'qena-clay-water-jug', 1], ['u-salma', 'embroidered-diamond-cushion-cover', 1], ['u-salma', 'heart-cutting-board', 2]]
  .forEach(([user_id, product_id, quantity]) => db.cartItems.push({ user_id, product_id, quantity, added_at: ago({ hours: 2 }) }));

// ---------- funding requests, documents and installments ----------
require('./mock/funding').requests.forEach((spec) => {
  const r = {
    id: spec.id, request_number: spec.request_number, maker_id: spec.maker_id, funder_id: spec.funder_id,
    purpose: spec.purpose, description: spec.description, voice_note_url: spec.voice_note_url,
    amount: spec.amount, repayment_months: spec.repayment_months, return_rate: 0.10,
    cost_breakdown: spec.cost_breakdown, monthly_sales_now: spec.monthly_sales_now, monthly_sales_expected: spec.monthly_sales_expected,
    expected_margin: spec.expected_margin, status: spec.status, decision_note: spec.decision_note, maker_reply: spec.maker_reply,
    submitted_at: ago(spec.submitted), decided_at: ago(spec.decided), disbursed_at: ago(spec.disbursed), created_at: ago(spec.submitted),
  };
  db.fundingRequests.push(r);
  (spec.documents || []).forEach((d) => db.fundingDocuments.push({ id: newId('fd'), request_id: r.id, file_url: d.file_url, file_name: d.file_name, uploaded_at: r.submitted_at }));
  if (r.disbursed_at) {
    const rows = buildInstallments(r, new Date(r.disbursed_at), newId);
    rows.slice(0, spec.paid_installments || 0).forEach((i) => { i.status = 'paid'; i.paid_at = new Date(i.due_date + 'T09:00:00Z').toISOString(); });
    db.fundingInstallments.push(...rows);
  }
});

// ---------- orders, parcels, items, payments and payouts ----------
const mockOrders = clone(require('./mock/orders'));
const deliveries = [];   // payouts are created in delivery order so installment collection replays correctly

mockOrders.forEach((spec) => {
  const address = db.addresses.find((a) => a.id === spec.address_id);
  const order = {
    id: newId('o'), order_number: spec.order_number, buyer_id: spec.buyer_id,
    shipping_address: { full_name: address.full_name, phone: address.phone, street: address.street, city: address.city, governorate: address.governorate },
    shipping_method: spec.shipping_method, items_total: 0, shipping_fee: db.shippingRates.find((s) => s.method === spec.shipping_method).price,
    promo_code_id: null, discount_amount: 0, grand_total: 0, status: spec.status, placed_at: ago(spec.placed),
    cancelled_at: ago(spec.cancelled), cancel_reason: spec.cancel_reason || null,
  };
  let feesTotal = 0;
  spec.parcels.forEach((ps) => {
    const vo = {
      id: newId('vo'), order_id: order.id, maker_id: ps.maker_id, status: ps.status, maker_total: 0, service_fee_total: 0, buyer_total: 0,
      courier: ps.courier || null, tracking_number: ps.tracking || null, shipped_at: ago(ps.shipped), delivered_at: ago(ps.delivered),
      created_at: order.placed_at,
    };
    ps.items.forEach(([productId, qty]) => {
      const p = db.products.find((x) => x.id === productId);
      const rate = feeRateFor(makerType(p.maker_id));
      const item = Object.assign({ id: newId('oi'), vendor_order_id: vo.id, product_id: p.id, product_name: p.name, quantity: qty, unit_maker_price: p.maker_price, service_fee_rate: rate }, orderLine(p.maker_price, rate, qty));
      db.orderItems.push(item);
      vo.maker_total += item.line_maker_total;
      vo.service_fee_total += item.line_service_fee;
      vo.buyer_total += item.line_buyer_total;
    });
    order.items_total += vo.buyer_total;
    feesTotal += vo.service_fee_total;
    db.vendorOrders.push(vo);
    if (vo.status === 'delivered') deliveries.push({ vo, paidAt: ago(ps.payout_paid) });
  });
  if (spec.promo) {
    const code = db.promoCodes.find((c) => c.code === spec.promo);
    order.promo_code_id = code.id;
    order.discount_amount = promoDiscount(code, order.items_total, feesTotal);
    db.promoUses.push({ promo_code_id: code.id, buyer_id: order.buyer_id, order_id: order.id });
  }
  order.grand_total = order.items_total + order.shipping_fee - order.discount_amount;
  db.orders.push(order);
  const pay = spec.payment;
  db.payments.push({
    id: newId('pay'), order_id: order.id, method: pay.method, provider: pay.provider, provider_reference: pay.reference,
    wallet_phone: pay.wallet_phone || null, amount: order.grand_total, status: pay.status,
    paid_at: pay.status === 'succeeded' || pay.status === 'refunded' ? order.placed_at : null, created_at: order.placed_at,
  });
});

deliveries.sort((a, b) => new Date(a.vo.delivered_at) - new Date(b.vo.delivered_at)).forEach(({ vo, paidAt }) => {
  const payout = { id: newId('mp'), maker_id: vo.maker_id, vendor_order_id: vo.id, gross_amount: vo.maker_total, installment_deduction: 0, net_amount: vo.maker_total, paid_at: paidAt, created_at: vo.delivered_at };
  collectDueInstallments(db, payout, new Date(vo.delivered_at));
  db.makerPayouts.push(payout);
});
markLate(db.fundingInstallments);

// ---------- incubator lessons and progress ----------
const mockLessons = require('./mock/lessons');
mockLessons.lessons.forEach((l) => db.lessons.push(Object.assign({}, l, { author_id: 'u-admin', published_at: ago(l.published), created_at: ago(l.published) || ago({ days: 2 }) })));
db.lessons.forEach((l) => { delete l.published; });
mockLessons.progress.forEach(([user_id, lesson_id, pct, doneDays]) => db.lessonProgress.push({
  user_id, lesson_id, progress_pct: pct, completed_at: doneDays ? ago({ days: doneDays }) : null, updated_at: ago({ days: doneDays || 1 }),
}));

// Helper used by several modules: a product's current price breakdown from its maker's type (BR-01, BR-02).
db.productPrice = (p) => priceBreakdown(p.maker_price, makerType(p.maker_id));
db.makerType = makerType;

module.exports = db;
