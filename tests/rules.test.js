// Unit tests for the business rules (no server needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../lib/pricing');
const orderRules = require('../lib/order-rules');
const fundingRules = require('../lib/funding-rules');

test('BR-01 / BR-02: the fee is added on top and depends on the maker type', () => {
  assert.deepEqual(pricing.FEE_RATES, { artisan: 0.15, productive_family: 0.15, person_of_determination: 0.10 });
  const a = pricing.priceBreakdown(1100, 'productive_family');
  assert.equal(a.maker_price, 1100);
  assert.equal(a.service_fee_amount, 165);
  assert.equal(a.buyer_price, 1265);
  const p = pricing.priceBreakdown(864, 'person_of_determination');
  assert.equal(p.service_fee_amount, 86);   // 86.4 rounded to the nearest pound
  assert.equal(p.buyer_price, 950);
  assert.equal(pricing.serviceFee(547, 0.15), 82);   // 82.05
  assert.throws(() => pricing.feeRateFor('unknown'));
});

test('BR-03: an order line is computed from its snapshot', () => {
  const l = pricing.orderLine(487, 0.15, 2);
  assert.equal(l.unit_service_fee, 73);
  assert.equal(l.unit_buyer_price, 560);
  assert.equal(l.line_maker_total, 974);
  assert.equal(l.line_service_fee, 146);
  assert.equal(l.line_buyer_total, 1120);
});

test('UC-21: AI pricing assistant — the AD-2 example (410 ÷ 0.75 = 547)', () => {
  const r = pricing.suggestFairPrice({ materials: 300, hours: 4, hourRate: 20, packaging: 30, margin: 0.25 });
  assert.equal(r.cost, 410);
  assert.equal(r.fair_price, 547);
  assert.equal(pricing.suggestFairPrice({ materials: 0, hours: 0, hourRate: 0, packaging: 0, margin: 0.2 }), null);
  assert.equal(pricing.suggestFairPrice({ materials: 100, margin: 1 }), null);
});

test('BR-14: the order status is worked out from the parcels', () => {
  const s = (status, parcels) => orderRules.shownStatus({ status }, parcels.map((x) => ({ status: x })));
  assert.equal(s('pending_payment', ['new']), 'pending_payment');
  assert.equal(s('paid', ['new', 'preparing']), 'paid');
  assert.equal(s('paid', ['shipped', 'preparing']), 'partly_shipped');
  assert.equal(s('paid', ['shipped', 'shipped']), 'shipped');
  assert.equal(s('paid', ['delivered', 'shipped']), 'partly_delivered');
  assert.equal(s('paid', ['delivered', 'cancelled']), 'delivered');
  assert.equal(s('cancelled', ['cancelled']), 'cancelled');
  // cash on delivery: the order goes ahead before it is paid
  const cod = (parcels) => orderRules.shownStatus({ status: 'pending_payment' }, parcels.map((x) => ({ status: x })), 'cod');
  assert.equal(cod(['new']), 'cod_confirmed');
  assert.equal(cod(['shipped']), 'shipped');
});

test('BR-15: cancel only before the first parcel ships', () => {
  const c = (status, parcels) => orderRules.canCancel({ status }, parcels.map((x) => ({ status: x })));
  assert.equal(c('paid', ['new', 'preparing']), true);
  assert.equal(c('pending_payment', ['new']), true);
  assert.equal(c('paid', ['new', 'shipped']), false);
  assert.equal(c('cancelled', ['cancelled']), false);
});

test('BR-11: a promo discount never exceeds Aseel\'s fees in the order', () => {
  assert.equal(orderRules.promoDiscount({ percent_off: 10 }, 2805, 366), 281);   // 280.5 rounded
  assert.equal(orderRules.promoDiscount({ amount_off: 500 }, 2000, 260), 260);   // capped by the fees
  assert.equal(orderRules.promoDiscount({ percent_off: 50 }, 1000, 130), 130);
});

test('BR-18: promo checks — once per buyer, first order only, minimum, dates', () => {
  const code = { id: 'c', is_active: true, starts_at: null, ends_at: null, max_uses: 10, used_count: 0, min_order: 500, first_order_only: true };
  const ctx = { itemsTotal: 800, buyerUsedCodeIds: [], buyerHasOrders: false };
  assert.equal(orderRules.checkPromo(code, ctx).ok, true);
  assert.match(orderRules.checkPromo(code, Object.assign({}, ctx, { buyerHasOrders: true })).reason, /first order/);
  assert.match(orderRules.checkPromo(code, Object.assign({}, ctx, { buyerUsedCodeIds: ['c'] })).reason, /already used/);
  assert.match(orderRules.checkPromo(code, Object.assign({}, ctx, { itemsTotal: 100 })).reason, /at least/);
  assert.match(orderRules.checkPromo(Object.assign({}, code, { ends_at: '2000-01-01' }), ctx).reason, /expired/);
  assert.match(orderRules.checkPromo(Object.assign({}, code, { used_count: 10 }), ctx).reason, /fully used/);
  assert.equal(orderRules.checkPromo(Object.assign({}, code, { is_active: false }), ctx).ok, false);
});

test('BR-16 / BR-17: 48-hour windows for damage reports and Fawry codes', () => {
  const now = new Date('2026-11-26T12:00:00Z');
  const pay = { method: 'fawry', status: 'pending', created_at: '2026-11-24T11:00:00Z' };
  assert.equal(orderRules.isFawryExpired(pay, now), true);
  assert.equal(orderRules.isFawryExpired(Object.assign({}, pay, { created_at: '2026-11-25T12:00:00Z' }), now), false);
  const parcel = (d) => ({ status: 'delivered', delivered_at: d });
  assert.equal(orderRules.canReportDamage(parcel('2026-11-25T12:00:00Z'), now), true);
  assert.equal(orderRules.canReportDamage(parcel('2026-11-24T11:00:00Z'), now), false);
});

test('BR-19: Sunday payouts for parcels delivered at least 3 days earlier', () => {
  const sunday = orderRules.nextSunday(new Date('2026-11-26T10:00:00'));   // a Thursday
  assert.equal(sunday.getDay(), 0);
  assert.equal(sunday.getDate(), 29);
  assert.equal(orderRules.payoutEligible('2026-11-26T00:00:00', sunday), true);
  assert.equal(orderRules.payoutEligible('2026-11-27T12:00:00', sunday), false);
});

test('BR-05 / UC-28: repayment plan — 10% fixed, installment rounded, last absorbs the difference', () => {
  const p = fundingRules.repaymentPlan(10000, 7);
  assert.equal(p.total, 11000);
  assert.equal(p.installment, 1571);
  assert.equal(p.last, 1574);
  assert.equal(p.amounts.reduce((s, a) => s + a, 0), 11000);
  const q = fundingRules.repaymentPlan(12345, 7);
  assert.equal(q.total, 13579.5);
  assert.equal(q.last, 1939.5);
  assert.equal(Math.round(q.amounts.reduce((s, a) => s + a, 0) * 100) / 100, 13579.5);
});

test('UC-37: installments start one month after the transfer', () => {
  let n = 0;
  const rows = fundingRules.buildInstallments({ id: 'r', amount: 3000, repayment_months: 3 }, new Date('2026-01-31T10:00:00Z'), () => 'i' + n++);
  assert.deepEqual(rows.map((r) => r.due_date), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(rows.map((r) => r.amount), [1100, 1100, 1100]);
});

test('BR-06: payouts collect whole due installments, oldest first', () => {
  const tables = {
    fundingRequests: [{ id: 'r', maker_id: 'm', status: 'repaying' }],
    fundingInstallments: [
      { id: 'a', request_id: 'r', installment_no: 1, due_date: '2026-10-01', amount: 1100, status: 'scheduled' },
      { id: 'b', request_id: 'r', installment_no: 2, due_date: '2026-11-01', amount: 1100, status: 'scheduled' },
      { id: 'c', request_id: 'r', installment_no: 3, due_date: '2026-12-01', amount: 1100, status: 'scheduled' },
    ],
  };
  const payout = { id: 'p', maker_id: 'm', gross_amount: 1500 };
  const collected = fundingRules.collectDueInstallments(tables, payout, new Date('2026-11-20'));
  assert.equal(collected, 1100);              // the second one does not fit: whole installments only
  assert.equal(payout.net_amount, 400);
  assert.equal(tables.fundingInstallments[0].status, 'paid');
  assert.equal(tables.fundingInstallments[1].status, 'late');   // overdue and not collected
  assert.equal(tables.fundingInstallments[2].status, 'scheduled');
});
