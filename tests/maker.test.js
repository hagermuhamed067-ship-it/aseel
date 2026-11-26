// Vendor (Artisan) Portal (UC-18 .. UC-31, UC-57; BR-01, BR-02, BR-09, BR-20; AD-2, AD-4, AD-5).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, flashOf, errorsOf, JPEG, uid, UUID } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('portal pages render', async () => {
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  for (const [p, text] of [['/artisan', 'Sales this month'], ['/artisan/products', 'Qena Clay Water Jug'], ['/artisan/products/new', 'pricing assistant'],
    ['/artisan/orders', 'Your parcels'], ['/artisan/earnings', 'Installment deduction'], ['/artisan/learning', 'Learn and grow']]) {
    const r = await m.req(p);
    assert.equal(r.status, 200, p);
    assert.ok(r.text.includes(text), p);
  }
  assert.ok((await m.req('/artisan/earnings')).text.includes('− EGP 1,100'), 'an installment was collected from a payout');
});

test('add a product: validation, fee on top, publish and archive (SD-2)', async () => {
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  let r = await m.multipart('/artisan/products', { name: 'Small Qena Cup', category_id: '1', stock_quantity: '5', maker_price: '200', action: 'publish', ar_enabled: '1', ar_model_url: 'not-a-model' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('AR needs a 3D model') && r.text.includes('at least one photo'), errorsOf(r.text));

  r = await m.multipart('/artisan/products', {
    name: 'Small Qena Cup', category_id: '1', stock_quantity: '5', maker_price: '200', action: 'publish',
    pricing_materials: '60', pricing_hours: '2', pricing_hour_rate: '40', pricing_packaging: '10', pricing_margin: '25',
  }, [{ field: 'photos', name: 'cup.jpg', type: 'image/jpeg', bytes: JPEG }]);
  const id = ((r.loc || '').match(new RegExp('/artisan/products/(' + UUID + ')/edit')) || [])[1];
  assert.ok(id, errorsOf(r.text));
  r = await m.follow(r);
  assert.ok(flashOf(r.text).includes('EGP 230') && flashOf(r.text).includes('EGP 200'), 'productive family: 15% added on top by the database');
  assert.ok(r.text.includes('value="25"'), 'pricing assistant inputs are saved');
  assert.ok((await m.req('/product/' + id)).text.includes('EGP 230'));
  await m.post('/artisan/products/' + id + '/status', { status: 'archived' });
  assert.equal((await m.req('/product/' + id)).status, 404);
});

test('fulfil a parcel: preparing then shipped (UC-25)', async () => {
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  const page = (await m.req('/artisan/orders')).text;
  const vo = page.match(new RegExp('Order AS-10477[\\s\\S]*?/artisan/orders/(' + UUID + ')/preparing'))[1];
  assert.equal((await m.post('/artisan/orders/' + vo + '/preparing', {})).status, 302);
  let r = await m.follow(await m.post('/artisan/orders/' + vo + '/shipped', { courier: '', tracking_number: '' }));
  assert.ok(flashOf(r.text).includes('Enter the courier'));
  r = await m.follow(await m.post('/artisan/orders/' + vo + '/shipped', { courier: 'Bosta', tracking_number: 'BO-99887766' }));
  assert.ok(flashOf(r.text).includes('Marked as shipped'));
});

test('incubator: filters and progress (UC-31)', async () => {
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  const r = await m.req('/artisan/learning?topic=pricing&type=article');
  assert.ok(r.text.includes('When to raise your price') && !r.text.includes('Photographing a piece'));
  const done = await m.follow(await m.post('/artisan/learning/' + uid('l-1') + '/progress', { progress: '100' }));
  assert.ok(flashOf(done.text).includes('Lesson completed'));
});

test('micro-funding: one open request, validation, repayment plan (UC-27, UC-28, BR-05, BR-20)', async () => {
  const om = client(srv.base);
  await om.login('om.mohamed@aseel.test');
  const open = (await om.req('/artisan/funding')).text;
  assert.ok(open.includes('FR-2033') && !open.includes('Send request to Aseel'));

  const h = client(srv.base);
  await h.login('hassan.el.fakharany@aseel.test');
  assert.ok((await h.req('/artisan/funding')).text.includes('Send request to Aseel'));
  let r = await h.post('/artisan/funding', { amount: '1000', repayment_months: '40', purpose: 'x', description: 'short', cost_breakdown: '', monthly_sales_now: '', monthly_sales_expected: '', expected_margin: '200' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('between EGP 2,000 and EGP 50,000'));
  r = await h.follow(await h.multipart('/artisan/funding', {
    amount: '10000', repayment_months: '7', purpose: 'A bigger kiln shelf set', description: 'More shelves let me fire twice as many pieces in each firing.',
    cost_breakdown: 'Shelves EGP 8,000 · posts EGP 2,000', monthly_sales_now: '5000', monthly_sales_expected: '8000', expected_margin: '35',
  }));
  assert.ok(flashOf(r.text).includes('was sent') && r.text.includes('Submitted'));
  assert.ok(r.text.includes('EGP 11,000') && r.text.includes('EGP 1,571') && r.text.includes('EGP 1,574'));
  r = await h.post('/artisan/funding', { amount: '5000', repayment_months: '6', purpose: 'Another', description: 'Another request that should not be allowed now.', cost_breakdown: 'x x x x x', monthly_sales_now: '1', monthly_sales_expected: '2', expected_margin: '20' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('already have an open funding request'));
});

test('a maker answers a funder\'s question (UC-57)', async () => {
  const d = client(srv.base);
  await d.login('dina.fathy@aseel.test');
  assert.ok((await d.req('/artisan/funding')).text.includes('A funder asked for more information'));
  const r = await d.follow(await d.post('/artisan/funding/' + uid('fr-2046') + '/reply', { reply: 'Attached the quotation; about 60 pieces a month.' }));
  assert.ok(flashOf(r.text).includes('listed for funders again') && r.text.includes('Listed for funders'));
});
