// Test helpers: start the app on a free port with a fresh in-memory PostgreSQL (PGlite) database loaded with the demo data,
// and a small HTTP client that keeps the session cookie.
// `node --test` runs every test file in its own process, so each file starts from the original demo data.
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEMO_PASSWORD = require('../data/mock/users').DEMO_PASSWORD;
const { uid } = require('../db/ids');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

async function startServer() {
  process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aseel-uploads-'));
  delete process.env.DATABASE_URL;
  process.env.PGLITE_DIR = 'memory://';
  await require('../lib/sql').connect();
  const app = require('../server');
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    base,
    close: () => new Promise((resolve) => {
      server.close(async () => {
        fs.rmSync(process.env.UPLOADS_DIR, { recursive: true, force: true });
        await require('../lib/sql').close();
        resolve();
      });
      server.closeAllConnections();
    }),
  };
}

function client(base) {
  let cookie = '';
  async function req(p, opts = {}) {
    const r = await fetch(base + p, Object.assign({}, opts, { redirect: 'manual', headers: Object.assign({ cookie }, opts.headers || {}) }));
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, loc: r.headers.get('location'), text: await r.text() };
  }
  const post = (p, data) => req(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });
  const json = (p, data) => req(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  const multipart = (p, fields, files = []) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    files.forEach(({ field, name, type, bytes }) => fd.append(field, new Blob([new Uint8Array(bytes)], { type }), name));
    return req(p, { method: 'POST', body: fd });
  };
  // Follows one redirect (to read the flash message on the next page).
  const follow = async (r) => (r.loc ? req(r.loc) : r);
  const login = (contact, password = DEMO_PASSWORD) => post('/login', { contact, password });
  return { req, post, json, multipart, follow, login };
}

const flashOf = (html) => ((html.match(/class="flash [^"]*">\s*<span>([^<]*)/) || [])[1] || '').replace(/&#39;/g, "'");
const errorsOf = (html) => [...html.matchAll(/class="(?:field-error|form-alert)"[^>]*>\s*(?:<strong>)?([^<]*)/g)].map((m) => m[1].trim()).join(' | ');
const htmlTag = (html) => (html.match(/<html[^>]*>/) || [''])[0];

// Tiny valid-looking file bodies for upload tests.
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];

// The uuid of a demo record from its mock id, e.g. uid('qena-clay-water-jug'), and a regex part that matches any uuid.
module.exports = { startServer, client, flashOf, errorsOf, htmlTag, JPEG, DEMO_PASSWORD, uid, UUID };
