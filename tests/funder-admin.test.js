// Funder dashboard (UC-32 .. UC-38; BR-05, BR-07, BR-21) and Admin panel (UC-39 .. UC-47, UC-52, UC-53; BR-08, BR-19).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, flashOf, errorsOf, uid, UUID } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('funder: listed applications only, filter, decide, transfer (AD-5, SD-4)', async () => {
  const f = client(srv.base);
  await f.login('karim@aseel.test');
  let r = await f.req('/funder');
  assert.ok(r.text.includes('Funding policy') && r.text.includes('FR-2041') && !r.text.includes('FR-2048'), 'BR-21');
  r = await f.req('/funder?maker_type=productive_family');
  assert.ok(r.text.includes('FR-2044') && !r.text.includes('FR-2041'));
  assert.equal((await f.req('/funder/applications/' + uid('fr-2048'))).status, 404);
  r = await f.req('/funder/applications/' + uid('fr-2041'));
  assert.ok(r.text.includes('Mini feasibility study') && r.text.includes('<audio') && r.text.includes('Track record'));

  r = await f.follow(await f.post('/funder/applications/' + uid('fr-2044') + '/decision', { decision: 'info', note: '' }));
  assert.ok(flashOf(r.text).includes('write your question'));
  r = await f.follow(await f.post('/funder/applications/' + uid('fr-2041') + '/decision', { decision: 'approve', note: 'Good plan' }));
  assert.ok(r.text.includes('Transfer the funding') && /I have transferred EGP [\d,]+/.test(r.text) && r.text.includes('Funded'));
  assert.ok((await f.req('/funder')).text.includes('Funded · transfer pending'), 'the investments table shows the pending transfer');

  const other = client(srv.base);
  await other.login('rania@aseel.test');   // pending funder (BR-08)
  assert.equal((await other.req('/funder')).loc, '/account-pending');

  r = await f.follow(await f.post('/funder/applications/' + uid('fr-2041') + '/disburse', {}));
  assert.ok(flashOf(r.text).includes('Transfer confirmed'));
  r = await f.req('/funder/applications/' + uid('fr-2041'));
  assert.equal((r.text.match(/<tr><th scope="row">\d+<\/th>/g) || []).length, 18, '18 monthly installments');
  assert.ok((await f.req('/funder/investments')).text.includes('Repaid so far'));
});

test('admin: overview and user approval (UC-39, UC-40)', async () => {
  const a = client(srv.base);
  await a.login('admin@aseel.test');
  assert.ok((await a.req('/admin')).text.includes('Service fees earned'));
  let r = await a.req('/admin/users?status=pending');
  assert.ok(r.text.includes('Khaled Mansour') && r.text.includes('Approve'));
  r = await a.follow(await a.post('/admin/users/' + uid('u-khaled') + '/approve', {}));
  assert.ok(flashOf(r.text).includes('approved and verified'));
  const k = client(srv.base);
  await k.login('khaled.mansour@aseel.test');
  assert.equal((await k.req('/artisan')).status, 200);

  const l = client(srv.base);
  await l.login('laila@aseel.test');
  await a.post('/admin/users/' + uid('u-laila') + '/suspend', {});
  assert.equal((await l.req('/account')).status, 302, 'a suspended user is logged out');
  await a.post('/admin/users/' + uid('u-laila') + '/reactivate', {});
  assert.equal((await a.req('/funder')).status, 302, 'admins cannot open the funder dashboard');
});

test('admin: products, Fawry, delivery, payouts (UC-41 .. UC-45)', async () => {
  const a = client(srv.base);
  await a.login('admin@aseel.test');
  assert.ok((await a.req('/admin/products?status=draft')).text.includes('Carved Olive Spoon Set'));
  const prods = (await a.req('/admin/products')).text;
  assert.ok(prods.includes('Low stock') && prods.includes('All crafts') && /Showing 1–20 of \d+ products/.test(prods));
  let r = await a.req('/admin/orders');
  assert.ok(r.text.includes('Needs action') && r.text.includes('Confirm Fawry payment · 71820394517'));
  const payId = r.text.match(new RegExp('/admin/payments/(' + UUID + ')/confirm'))[1];
  r = await a.follow(await a.post('/admin/payments/' + payId + '/confirm', {}));
  assert.ok(flashOf(r.text).includes('Fawry payment confirmed'));

  r = await a.req('/admin/orders');
  const vo = r.text.match(new RegExp('#AS-10482<[\\s\\S]*?<th scope="row">Om Mohamed</th>[\\s\\S]*?/admin/vendor-orders/(' + UUID + ')/deliver'))[1];
  r = await a.follow(await a.post('/admin/vendor-orders/' + vo + '/deliver', {}));
  assert.ok(flashOf(r.text).includes('Payout of EGP'), flashOf(r.text));
  r = await a.follow(await a.post('/admin/vendor-orders/' + vo + '/deliver', {}));
  assert.ok(flashOf(r.text).includes('Only a shipped parcel'), 'cannot deliver twice');
  r = await a.follow(await a.post('/admin/payouts/pay-all', {}));
  assert.ok(/marked as paid|No payouts/.test(flashOf(r.text)));
});

test('admin: funding check (UC-46, BR-21)', async () => {
  const a = client(srv.base);
  await a.login('admin@aseel.test');
  assert.ok((await a.req('/admin/funding')).text.includes('List for funders'));
  let r = await a.follow(await a.post('/admin/funding/' + uid('fr-2048') + '/check', { action: 'not_suitable', note: '' }));
  assert.ok(flashOf(r.text).includes('write a note'));
  r = await a.follow(await a.post('/admin/funding/' + uid('fr-2048') + '/check', { action: 'list' }));
  assert.ok(flashOf(r.text).includes('now listed for funders'));
});

test('admin: messages, promo codes, lessons, revenue (UC-47, UC-52, UC-53)', async () => {
  const a = client(srv.base);
  await a.login('admin@aseel.test');
  assert.ok((await a.req('/admin/content')).text.includes('Contact Us messages'));
  let r = await a.follow(await a.post('/admin/promo-codes', { code: 'EID20', kind: 'percent', value: '20', min_order: '600', description: 'Eid offer' }));
  assert.ok(flashOf(r.text).includes('EID20 created'));
  r = await a.post('/admin/promo-codes', { code: 'EID20', kind: 'percent', value: '200', min_order: '' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('already exists'), errorsOf(r.text));
  r = await a.follow(await a.post('/admin/lessons', { title: 'Shipping abroad', topic: 'marketing', lesson_type: 'article', content: 'Short text that is long enough to pass validation rules.' }));
  assert.ok(flashOf(r.text).includes('saved as a draft'));
  await a.post('/admin/lessons/' + uid('l-7') + '/status', { status: 'published' });
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  assert.ok((await m.req('/artisan/learning')).text.includes('Selling to tourists'));
  const content = (await a.req('/admin/content')).text;
  assert.ok(content.includes('Premium listings') && content.includes('Not launched') && content.includes('Planned revenue stream') && content.includes('Service fees by month'));
});
