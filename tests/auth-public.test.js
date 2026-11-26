// Accounts (UC-01, UC-02, UC-03, UC-48, SD-1) and public pages (UC-06 .. UC-11, UC-49).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, flashOf, errorsOf, uid } = require('./helpers');

const JUG = uid('qena-clay-water-jug');
const VASE = uid('olive-moon-vase');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('public pages render', async () => {
  const c = client(srv.base);
  const pages = [
    ['/', 'Four crafts, one heritage.'], ['/shop', 'Choose a craft.'], ['/shop/pottery', 'Pottery'],
    ['/shop/textiles?sort=price_asc&made_by=productive_family&in_stock=1', 'Textiles'], ['/shop?q=qena', 'pieces found for “qena”'],
    ['/product/' + JUG, 'Price breakdown'], ['/exhibition', 'The Clay Room'], ['/about', 'We would love to hear from you.'],
    ['/login', 'I am joining as'], ['/register', 'Create your account'], ['/forgot-password', 'Forgot password'], ['/accessibility', 'Make Aseel work your way.'],
  ];
  for (const [p, text] of pages) {
    const r = await c.req(p);
    assert.equal(r.status, 200, p);
    assert.ok(r.text.includes(text), p + ' should contain ' + text);
  }
  assert.equal((await c.req('/nope')).status, 404);
  assert.equal((await c.req('/reset-password/bad')).status, 410);
  assert.equal((await c.req('/product/' + uid('carved-olive-spoon-set'))).status, 404, 'a draft product is hidden');
  assert.equal((await c.req('/product/not-a-uuid')).status, 404);
});

test('product page: price breakdown (BR-01), AR only with a model (BR-09), shipping 85 / 150', async () => {
  const c = client(srv.base);
  const jug = (await c.req('/product/' + JUG)).text;
  assert.ok(jug.includes('EGP 1,100') && jug.includes('EGP 165') && jug.includes('EGP 1,265'));
  assert.ok(!jug.includes('id="ar-open"'), 'no AR for the jug (as in the Final Design)');
  assert.ok(jug.includes('Standard EGP 85 · Express EGP 150') && jug.includes('in stock · ships in'));
  assert.ok((await c.req('/product/' + uid('black-qena-vessel'))).text.includes('id="ar-open"'), 'AR when a 3D model is attached (BR-09)');
  const vase = (await c.req('/product/' + VASE)).text;
  assert.ok(vase.includes('EGP 864') && vase.includes('EGP 86') && vase.includes('EGP 950') && vase.includes('10%'));
  assert.ok(!vase.includes('id="ar-open"'));
});

test('filters and sort (UC-08)', async () => {
  const c = client(srv.base);
  assert.ok((await c.req('/shop/pottery?ar=1')).text.includes('of 2 pieces'));
  const pod = (await c.req('/shop/pottery?made_by=person_of_determination&sort=price_desc')).text;
  assert.ok(!pod.includes('by Om Mohamed') && pod.includes('by Youssef Ahmed'));
  const shop = (await c.req('/shop')).text;
  assert.ok(shop.includes('Choose a craft.') && !shop.includes('id="filters-form"'), 'the shop shows the crafts only (Final Design p. 9)');
  assert.ok((await c.req('/shop?q=brass+lantern')).text.includes('No pieces found for “brass lantern”'));
});

test('login errors and redirects (SD-1)', async () => {
  const c = client(srv.base);
  let r = await c.post('/login', { contact: 'salma@aseel.test', password: 'wrong' });
  assert.equal(r.status, 401);
  assert.ok(r.text.includes('The email/phone or password is incorrect.'));
  r = await c.login('omar@aseel.test');
  assert.equal(r.status, 403);
  assert.ok(r.text.includes('This account is not active'));
  r = await c.login('tarek@aseel.test');
  assert.ok(r.status === 403 && r.text.includes('declined'));

  const pending = client(srv.base);
  r = await pending.login('khaled.mansour@aseel.test');
  assert.equal(r.loc, '/account-pending');
  assert.ok((await pending.req('/account-pending')).text.includes('Account pending'));
  assert.equal((await pending.req('/artisan')).loc, '/account-pending', 'BR-08');

  const maker = client(srv.base);
  r = await maker.login('01011111111');
  assert.equal(r.loc, '/artisan', 'login by phone');

  const buyer = client(srv.base);
  r = await buyer.post('/login', { contact: 'salma@aseel.test', password: 'Aseel@2026', next: '/product/' + VASE });
  assert.equal(r.loc, '/product/' + VASE);
  r = await client(srv.base).post('/login', { contact: 'salma@aseel.test', password: 'Aseel@2026', next: '//evil.com/x' });
  assert.equal(r.loc, '/x', 'next never leaves the site');
});

test('buyer actions: add to cart, favorites; visitors are sent to log in', async () => {
  const guest = client(srv.base);
  let r = await guest.post('/cart/add', { product_id: VASE });
  assert.ok(r.loc.startsWith('/login?next='));

  const b = client(srv.base);
  await b.login('salma@aseel.test');
  const before = (await b.req('/')).text.match(/Cart, (\d+) items?/)[1];
  r = await b.follow(await b.post('/cart/add', { product_id: VASE, quantity: '2' }));
  assert.ok(flashOf(r.text).includes('added to your cart'));
  const afterCount = (await b.req('/')).text.match(/Cart, (\d+) items?/)[1];
  assert.equal(Number(afterCount), Number(before) + 2);
  await b.post('/favorites/' + VASE, {});
  assert.ok((await b.req('/product/' + VASE)).text.includes('Saved to favorites'));
});

test('register (UC-01, AD-1)', async () => {
  let r = await client(srv.base).post('/register', { role: 'maker', full_name: 'A', contact: 'bad', password: '123', confirm: '1' });
  assert.equal(r.status, 422);
  assert.ok(r.text.includes('Please choose your craft.') && r.text.includes('Enter a valid email'), errorsOf(r.text));

  r = await client(srv.base).post('/register', { role: 'buyer', full_name: 'Nour Test', contact: 'nour@test.com', password: 'longpass1', confirm: 'longpass1', agree: '1' });
  assert.equal(r.loc, '/account', 'buyers are active at once');
  r = await client(srv.base).post('/register', { role: 'buyer', full_name: 'Nour Test', contact: 'nour@test.com', password: 'longpass1', confirm: 'longpass1', agree: '1' });
  assert.ok(r.status === 422 && r.text.includes('already exists'));

  const m = client(srv.base);
  r = await m.post('/register', { role: 'maker', full_name: 'Samia Test', contact: '01555555555', password: 'longpass1', confirm: 'longpass1', craft: 'Textiles', maker_type: 'person_of_determination', city: 'Minya', agree: '1', onboarding_support: '1' });
  assert.equal(r.loc, '/account-pending', 'makers start as pending');
  assert.ok((await m.req('/account-pending')).text.includes('accessibility support'));
});

test('forgot and reset password (UC-48, BR-13)', async () => {
  const c = client(srv.base);
  let r = await c.post('/forgot-password', { contact: 'laila@aseel.test' });
  const link = (r.text.match(/href="(\/reset-password\/[a-f0-9]+)"/) || [])[1];
  assert.ok(link && r.text.includes('Demo mode'));
  r = await c.post('/forgot-password', { contact: 'nobody@aseel.test' });
  assert.ok(r.text.includes('Check your inbox') && !r.text.includes('Open the reset link'), 'same answer for an unknown account');
  assert.equal((await c.req(link)).status, 200);
  assert.equal((await c.post(link, { password: 'newpass123', confirm: 'nope' })).status, 422);
  assert.equal((await c.post(link, { password: 'newpass123', confirm: 'newpass123' })).loc, '/login');
  assert.equal((await c.req(link)).status, 410, 'single use');
  assert.equal((await client(srv.base).login('laila@aseel.test', 'newpass123')).loc, '/account');
});

test('contact form (UC-49)', async () => {
  const c = client(srv.base);
  let r = await c.post('/contact', { name: '', email: 'x', message: '' });
  assert.ok(r.status === 422 && r.text.includes('Please enter your name.'));
  r = await c.post('/contact', { name: 'Hana', email: 'hana@test.com', message: 'Hello Aseel team' });
  assert.equal(r.status, 302);
});
