// `npm run db:reset` — deletes all data and creates the schema and demo data again.
// PGlite: removes the .data/pglite folder. PostgreSQL / Supabase (DATABASE_URL): drops and recreates the public schema.
const fs = require('fs');
const path = require('path');

(async () => {
  if (process.env.DATABASE_URL) {
    const pg = require('pg');
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: /supabase|sslmode=require/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined });
    await client.connect();
    await client.query('drop schema public cascade; create schema public;');
    await client.end();
  } else {
    const dir = process.env.PGLITE_DIR || path.join(__dirname, '..', '.data', 'pglite');
    if (!dir.startsWith('memory://')) fs.rmSync(dir, { recursive: true, force: true });
  }
  const sql = require('../lib/sql');
  await sql.connect();
  const n = await sql.one('select (select count(*) from users) as users, (select count(*) from products) as products, (select count(*) from orders) as orders');
  console.log('Database ready (' + sql.engineName() + '): ' + n.users + ' users, ' + n.products + ' products, ' + n.orders + ' orders.');
  await sql.close();
})().catch((e) => { console.error(e); process.exit(1); });
