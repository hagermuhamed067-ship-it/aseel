// Cart, promo codes, checkout, payments and orders (UC-12 .. UC-17, UC-50, UC-51, UC-54 .. UC-56; BR-03, BR-04, BR-10 .. BR-18; AD-3, AD-6).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, flashOf, errorsOf, JPEG, uid, UUID } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('promo codes (UC-50, BR-11, BR-18)', async () => {
  const b = client(srv.base);
  await b.login('salma@aseel.test');
  assert.ok((await b.req('/cart')).text.includes('Order summary'));
  let r = await b.follow(await b.post('/cart/promo', { code: 'WELCOME10' }));
  assert.ok(flashOf(r.text).includes('already used'), 'once per buyer');
  r = await b.follow(await b.post('/cart/promo', { code: 'RAMADAN15' }));
  assert.ok(flashOf(r.text).includes('expired'));
  r = await b.follow(await b.post('/cart/promo', { code: 'heritage100' }));
  assert.ok(r.text.includes('HERITAGE100 applied') && r.text.includes('− EGP 100'));

  const n = client(srv.base);
  await n.post('/register', { role: 'buyer', full_name: 'New Buyer', contact: 'newbuyer@test.com', password: 'longpass1', confirm: 'longpass1', agree: '1' });
  await n.post('/cart/add', { product_id: uid('olive-moon-vase'), quantity: '1' });
  r = await n.follow(await n.post('/cart/promo', { code: 'WELCOME10' }));
  assert.ok(r.text.includes('WELCOME10 applied'), 'first-order code for a new buyer');

  const l = client(srv.base);
  await l.login('laila@aseel.test');
  await l.post('/cart/add', { product_id: uid('olive-moon-vase'), quantity: '1' });
  r = await l.follow(await l.post('/cart/promo', { code: 'WELCOME10' }));
  assert.ok(flashOf(r.text).includes('first order only'));
});

test('checkout with a declined then approved card, then cancel (AD-3, AD-6, BR-15)', async () => {
  const b = client(srv.base);
  await b.login('salma@aseel.test');
  await b.post('/cart/promo', { code: 'HERITAGE100' });
  await b.post('/cart/update', { product_id: uid('heart-cutting-board'), quantity: '1' });
  await b.post('/cart/shipping', { shipping_method: 'express' });
  assert.ok((await b.req('/checkout')).text.includes('Payment method'));

  let r = await b.post('/checkout', { address_id: 'new', full_name: '', phone: 'x', street: '', city: '', governorate: '', shipping_method: 'express', payment_method: 'mobile_wallet', wallet_phone: '12' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('Enter a valid phone number') && r.text.includes('phone number of your mobile wallet'), errorsOf(r.text));

  r = await b.req('/checkout');
  assert.ok(r.text.includes('value="14 Abbas El-Akkad St., Apartment 6"'), 'the form starts with the saved address');
  const SALMA = { full_name: 'Salma Adel', phone: '01023456789', street: '14 Abbas El-Akkad St., Apartment 6', city: 'Nasr City', governorate: 'Cairo', save_address: '1' };
  r = await b.post('/checkout', Object.assign({}, SALMA, { governorate: 'Atlantis', shipping_method: 'express', payment_method: 'card' }));
  assert.ok(r.status === 422 && r.text.includes('Choose the governorate.'));
  r = await b.post('/checkout', Object.assign({}, SALMA, { shipping_method: 'express', payment_method: 'card' }));
  assert.match(r.loc || '', /\/orders\/AS-\d+\/pay/, errorsOf(r.text) + flashOf(r.text));
  const num = r.loc.match(/AS-\d+/)[0];
  assert.ok((await b.req('/cart')).text.includes('Your cart is empty'));
  assert.ok((await b.req('/orders/' + num + '/pay')).text.includes('Secure card payment'));

  r = await b.post('/orders/' + num + '/pay', { card_number: '4000 0000 0000 0002', expiry: '12/30', cvc: '123', card_name: 'Salma Adel' });
  assert.equal(r.status, 402);
  assert.ok(r.text.includes('Your card was declined'));
  assert.ok((await b.req('/orders/' + num)).text.includes('Your card payment did not go through'), 'the order stays saved');

  r = await b.post('/orders/' + num + '/pay', { card_number: '4242424242424242', expiry: '12/30', cvc: '123', card_name: 'Salma Adel' });
  assert.ok((r.loc || '').includes('paid=1'));
  r = await b.req('/orders/' + num + '?paid=1');
  assert.ok(r.text.includes('Thank you — your order was received') && r.text.includes('HERITAGE100') && r.text.includes('EGP 150'));
  assert.equal((r.text.match(/<h2 id="parcel-title-/g) || []).length, 3, 'one parcel per maker (BR-04)');

  r = await b.follow(await b.post('/orders/' + num + '/cancel', {}));
  assert.ok(r.text.includes('This order was canceled') && r.text.includes('Refunded'));
  await b.post('/cart/add', { product_id: uid('olive-moon-vase'), quantity: '2' });
  await b.post('/cart/add', { product_id: uid('basalt-bowl-collection'), quantity: '1' });
  r = await b.follow(await b.post('/cart/promo', { code: 'HERITAGE100' }));
  assert.ok(r.text.includes('HERITAGE100 applied'), 'the code is free again after the cancel');

  r = await b.post('/checkout', { full_name: 'Salma Adel', phone: '01023456789', street: '9 Nile St., Flat 2', city: 'Zamalek', governorate: 'Cairo', save_address: '1', shipping_method: 'standard', payment_method: 'fawry' });
  const fNum = r.loc.match(/AS-\d+/)[0];
  r = await b.req('/orders/' + fNum + '?placed=1');
  assert.ok(r.text.includes('Thank you — your order was received') && r.text.includes('Pay with Fawry') && r.text.includes('The code is valid until'));
  await b.post('/cart/add', { product_id: uid('olive-moon-vase'), quantity: '1' });
  assert.match((await b.req('/cart')).text, /selected>Cairo — Zamalek</, 'address saved and chosen for next time');
  const overview = await b.req('/account');
  assert.ok(overview.text.includes('Welcome back, Salma') && overview.text.includes('Tracking order') && overview.text.includes('Order history'));
  assert.ok((await b.req('/account/orders')).text.includes('Your orders'));
  assert.ok((await b.req('/account/favorites')).text.includes('Pieces you saved'));
});

test('orders: Fawry renewal, rating once, damage report, no cancel after shipping', async () => {
  const b = client(srv.base);
  await b.login('salma@aseel.test');
  let r = await b.req('/orders/AS-10463');
  assert.ok(r.text.includes('Get a new Fawry code'));
  r = await b.follow(await b.post('/orders/AS-10463/fawry-code', {}));
  assert.ok(flashOf(r.text).includes('Your new Fawry code'));

  r = await b.req('/orders/AS-10450');
  assert.ok(r.text.includes('Rate this piece') && r.text.includes('Arrived damaged'));
  const itemId = r.text.match(new RegExp('name="order_item_id" value="(' + UUID + ')"'))[1];
  const voId = r.text.match(new RegExp('name="vendor_order_id" value="(' + UUID + ')"'))[1];
  r = await b.follow(await b.post('/orders/AS-10450/rate', { order_item_id: itemId, vendor_order_id: voId, rating: '5', comment: 'Lovely vase' }));
  assert.ok(r.text.includes('Your rating') && !r.text.includes('Rate this piece'));
  r = await b.follow(await b.post('/orders/AS-10450/rate', { order_item_id: itemId, vendor_order_id: voId, rating: '4' }));
  assert.ok(flashOf(r.text).includes('already rated'), 'BR-12');

  r = await b.follow(await b.multipart('/orders/AS-10450/damage', { vendor_order_id: voId, order_item_id: itemId, note: 'Cracked' }, [{ field: 'photo', name: 'crack.jpg', type: 'image/jpeg', bytes: JPEG }]));
  assert.ok(flashOf(r.text).includes('sent to Aseel support'), flashOf(r.text));
  r = await b.req('/orders/AS-10311');
  assert.ok(!r.text.includes('Arrived damaged') && r.text.includes('were possible until'), 'BR-16 window closed');
  r = await b.req('/orders/AS-10482');
  assert.ok(!r.text.includes('>Cancel order<') && r.text.includes('can no longer be canceled'));
  assert.equal((await b.req('/artisan')).status, 302, 'buyers cannot open the vendor portal');
});

test('mobile wallet payment and order privacy', async () => {
  const l = client(srv.base);
  await l.login('laila@aseel.test');
  await l.post('/cart/add', { product_id: uid('kilim-throw'), quantity: '1' });
  let r = await l.post('/checkout', { full_name: 'Laila Samir', phone: '01112345678', street: '22 El-Merghany St., Apartment 4', city: 'Heliopolis', governorate: 'Cairo', shipping_method: 'standard', payment_method: 'mobile_wallet', wallet_phone: '01112345678' });
  const num = r.loc.match(/AS-\d+/)[0];
  assert.ok((await l.req('/orders/' + num)).text.includes('We sent a payment request'));
  r = await l.follow(await l.post('/orders/' + num + '/wallet-confirm', {}));
  assert.ok(flashOf(r.text).includes('Payment received from your mobile wallet'));
  assert.equal((await l.req('/orders/AS-10482')).status, 404, 'another buyer\'s order is hidden');
});

test('cash on delivery: one maker only, shipped before payment, paid on delivery, or refused at the door', async () => {
  const LAILA = { full_name: 'Laila Samir', phone: '01112345678', street: '22 El-Merghany St., Apartment 4', city: 'Heliopolis', governorate: 'Cairo', shipping_method: 'standard', payment_method: 'cod' };
  const l = client(srv.base);
  await l.login('laila@aseel.test');
  await l.post('/cart/add', { product_id: uid('sand-dune-vase'), quantity: '1' });
  await l.post('/cart/add', { product_id: uid('olive-moon-vase'), quantity: '1' });
  assert.ok((await l.req('/checkout')).text.includes('Only when all pieces come from one maker'), 'the option is off for two makers');
  let r = await l.post('/checkout', LAILA);
  assert.equal(r.status, 422);
  assert.ok(errorsOf(r.text).includes('Cash on delivery is available when all pieces come from one maker'));
  await l.post('/cart/remove', { product_id: uid('olive-moon-vase') });

  // Places the order, then the maker ships it before it is paid. Returns the order number and the parcel id.
  const maker = client(srv.base);
  await maker.login('om.mohamed@aseel.test');
  const placeAndShip = async () => {
    const placed = await l.post('/checkout', LAILA);
    const num = placed.loc.match(/AS-\d+/)[0];
    const page = await l.req('/orders/' + num + '?placed=1');
    assert.ok(page.text.includes('Pay on delivery') && page.text.includes('in cash to the courier'));
    const chunk = (await maker.req('/artisan/orders')).text.split('id="p-').find((c) => c.includes('#' + num));
    assert.ok(chunk.includes('Cash on delivery:') && !chunk.includes('Do not ship yet'), 'the maker may ship before payment');
    const voId = chunk.match(new RegExp('^(' + UUID + ')'))[1];
    const shipped = await maker.follow(await maker.post('/artisan/orders/' + voId + '/shipped', { courier: 'Bosta', tracking_number: 'BO-1234567' }));
    assert.ok(flashOf(shipped.text).includes('Marked as shipped'), flashOf(shipped.text));
    return { num, voId };
  };

  const admin = client(srv.base);
  await admin.login('admin@aseel.test');
  const first = await placeAndShip();
  assert.ok((await admin.req('/admin/orders')).text.includes('collected'), 'the admin sees the cash-collected button');
  r = await admin.follow(await admin.post('/admin/vendor-orders/' + first.voId + '/deliver', {}));
  assert.ok(flashOf(r.text).includes('cash collected'), flashOf(r.text));
  r = await l.req('/orders/' + first.num);
  assert.ok(r.text.includes('Cash on delivery, collected by the courier') && r.text.includes('>Paid<'), 'paid on delivery');

  await l.post('/cart/add', { product_id: uid('sand-dune-vase'), quantity: '1' });
  const before = (await l.req('/product/' + uid('sand-dune-vase'))).text.match(/(\d+) in stock/)[1];
  const second = await placeAndShip();
  r = await admin.follow(await admin.post('/admin/vendor-orders/' + second.voId + '/refused', {}));
  assert.ok(flashOf(r.text).includes('refused the parcel'), flashOf(r.text));
  assert.ok((await l.req('/orders/' + second.num)).text.includes('This order was canceled'));
  assert.equal((await l.req('/product/' + uid('sand-dune-vase'))).text.match(/(\d+) in stock/)[1], before, 'stock restored');
});
