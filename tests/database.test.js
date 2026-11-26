// The database computes fees and totals (NFR-03) and enforces rules with constraints. These tests check that the generated
// columns give exactly the same numbers as lib/pricing.js and lib/funding-rules.js, and that bad data is refused.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../lib/pricing');
const fundingRules = require('../lib/funding-rules');
const { uid } = require('../db/ids');

let sql;
before(async () => {
  delete process.env.DATABASE_URL;
  process.env.PGLITE_DIR = 'memory://';
  sql = require('../lib/sql');
  await sql.connect();
});
after(() => sql.close());

const rejects = async (promise, re) => assert.rejects(promise, (e) => re.test(e.message));

test('demo data is loaded', async () => {
  const n = await sql.one('select (select count(*) from users) u, (select count(*) from products) p, (select count(*) from orders) o, (select count(*) from product_reviews) r');
  assert.equal(n.u, 21);
  assert.equal(n.p, 99);
  assert.ok(n.o > 10 && n.r > 40);
});

test('BR-01 / BR-02: product prices from the database equal lib/pricing.js', async () => {
  const rows = await sql.query('select p.maker_price, p.service_fee_rate, p.service_fee_amount, p.buyer_price, mp.maker_type from products p join maker_profiles mp on mp.user_id = p.maker_id');
  for (const r of rows) {
    const b = pricing.priceBreakdown(r.maker_price, r.maker_type);
    assert.equal(r.service_fee_rate, b.service_fee_rate);
    assert.equal(r.service_fee_amount, b.service_fee_amount);
    assert.equal(r.buyer_price, b.buyer_price);
  }
  const jug = await sql.one('select buyer_price from products where id = $1', [uid('qena-clay-water-jug')]);
  assert.equal(jug.buyer_price, 1265);
});

test('BR-02: changing the maker type re-prices all their products', async () => {
  const om = uid('u-om-mohamed');
  await sql.query("update maker_profiles set maker_type = 'person_of_determination' where user_id = $1", [om]);
  const jug = await sql.one('select service_fee_rate, buyer_price from products where id = $1', [uid('qena-clay-water-jug')]);
  assert.equal(jug.service_fee_rate, 0.1);
  assert.equal(jug.buyer_price, 1210);
  await sql.query("update maker_profiles set maker_type = 'productive_family' where user_id = $1", [om]);
  assert.equal((await sql.one('select buyer_price from products where id = $1', [uid('qena-clay-water-jug')])).buyer_price, 1265);
});

test('BR-03 / BR-04: order lines and parcel totals are computed by the database', async () => {
  const items = await sql.query('select * from order_items');
  for (const i of items) {
    const l = pricing.orderLine(i.unit_maker_price, i.service_fee_rate, i.quantity);
    assert.equal(i.unit_buyer_price, l.unit_buyer_price);
    assert.equal(i.line_buyer_total, l.line_buyer_total);
    assert.equal(i.line_service_fee, l.line_service_fee);
  }
  const bad = await sql.query(`select v.id from vendor_orders v where v.buyer_total <> (select coalesce(sum(line_buyer_total), 0) from order_items where vendor_order_id = v.id)`);
  assert.equal(bad.length, 0);
  const totals = await sql.query('select items_total, shipping_fee, discount_amount, grand_total from orders');
  totals.forEach((o) => assert.equal(o.grand_total, o.items_total + o.shipping_fee - o.discount_amount));
});

test('BR-05: total repayable and installment are generated columns equal to the repayment plan', async () => {
  const rows = await sql.query('select amount, repayment_months, total_repayable, installment_amount from funding_requests');
  for (const r of rows) {
    const p = fundingRules.repaymentPlan(r.amount, r.repayment_months);
    assert.equal(r.total_repayable, p.total);
    assert.equal(r.installment_amount, p.installment);
  }
});

test('constraints refuse bad data (BR-05, BR-09, BR-12, BR-20)', async () => {
  const p = uid('olive-moon-vase');
  await rejects(sql.query('update products set ar_enabled = true, ar_model_url = null where id = $1', [p]), /ar_needs_model/);
  await rejects(sql.query('update products set stock_quantity = -1 where id = $1', [p]), /check/i);
  await rejects(sql.query("insert into funding_requests (request_number, maker_id, purpose, amount, repayment_months) values ('FR-9', $1, 'x', 60000, 12)", [uid('u-hassan')]), /check/i);
  // Om Mohamed already has an open (repaying) request.
  await rejects(sql.query("insert into funding_requests (request_number, maker_id, purpose, amount, repayment_months) values ('FR-9', $1, 'x', 5000, 12)", [uid('u-om-mohamed')]), /funding_one_open_request/);
  const reviewed = await sql.one('select order_item_id, product_id, buyer_id from product_reviews limit 1');
  await rejects(sql.query('insert into product_reviews (order_item_id, product_id, buyer_id, rating) values ($1, $2, $3, 5)', [reviewed.order_item_id, reviewed.product_id, reviewed.buyer_id]), /unique|duplicate/i);
  await rejects(sql.query("insert into promo_codes (code, percent_off, amount_off) values ('BOTH', 10, 50)"), /promo_one_kind/);
});
