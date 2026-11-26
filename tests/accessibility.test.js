// Accessibility settings (UC-04, UC-05, NFR-01) — Final Design p. 8.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, htmlTag } = require('./helpers');

let srv;
before(async () => { srv = await startServer(); });
after(() => srv.close());

test('every page has the accessibility tools and the floating Accessibility button', async () => {
  const v = client(srv.base);
  for (const p of ['/', '/shop', '/login', '/register', '/exhibition', '/nope']) {
    const r = await v.req(p);
    assert.ok(r.text.includes('id="a11y-fab"') && r.text.includes('id="a11y-panel"'), p);
  }
});

test('visitors: settings stay in the browser', async () => {
  const v = client(srv.base);
  const r = await v.req('/accessibility');
  assert.ok(r.text.includes('Make Aseel work your way.') && r.text.includes('Log in to save them to your account.'));
  assert.ok(r.text.includes('“Open my orders”') && r.text.includes('Live preview') && r.text.includes('Apply settings'));
  assert.ok(r.text.includes('Skip to main content'));
  assert.equal((await v.json('/accessibility', { text_size: 'large' })).status, 401);
});

test('logged-in users: settings are saved to the account', async () => {
  const b = client(srv.base);
  await b.login('salma@aseel.test');
  let r = await b.post('/accessibility', { text_size: 'extra_large', high_contrast: '1', reading_speed: '1.25', keyboard_navigation: '1' });
  assert.equal(r.loc, '/accessibility');
  r = await b.req('/accessibility');
  assert.equal(htmlTag(r.text), '<html lang="en" class="ts-extra_large hc kbd">');
  assert.ok(r.text.includes('(1.25×)') && r.text.includes('They are saved to your account.'));

  await b.post('/accessibility', { text_size: 'default', reading_speed: '1' });
  assert.equal(htmlTag((await b.req('/')).text), '<html lang="en" class="ts-default">', 'unticked boxes are turned off');

  await b.json('/accessibility', { high_contrast: true });
  assert.ok((await b.req('/accessibility')).text.includes('class="ts-default hc"'));

  await b.post('/accessibility', { text_size: 'huge', reading_speed: '9' });
  assert.ok((await b.req('/accessibility')).text.includes('class="ts-default'), 'invalid values are ignored');
});

test('portal users get the page inside their portal', async () => {
  const m = client(srv.base);
  await m.login('om.mohamed@aseel.test');
  const r = await m.req('/accessibility');
  assert.ok(r.text.includes('class="portal"') && r.text.includes('aria-current="page">Accessibility</a>'));
});
