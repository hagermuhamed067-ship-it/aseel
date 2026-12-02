// Database connection. Two engines, one API:
//   • DATABASE_URL set  → PostgreSQL / Supabase through `pg`.
//   • otherwise         → PGlite (real PostgreSQL in Node) saved in PGLITE_DIR (default .data/pglite);
//                          PGLITE_DIR=memory:// keeps it in memory (used by the tests).
// On first start the schema (db/schema.sql) is created and the mock data is loaded (db/seed.js).
// API: query(sql, params) → rows · one(sql, params) → first row or null · tx(async (q) => …) → one transaction.
const fs = require('fs');
const path = require('path');

const SCHEMA = path.join(__dirname, '..', 'db', 'schema.sql');
let ready = null;
let engine = null;

// numeric → number, bigint → number, date → 'YYYY-MM-DD' text (same shapes for both engines).
const NUMERIC = 1700;
const INT8 = 20;
const DATE = 1082;

async function openPg() {
  const pg = require('pg');
  pg.types.setTypeParser(NUMERIC, (v) => (v === null ? null : Number(v)));
  pg.types.setTypeParser(INT8, (v) => (v === null ? null : Number(v)));
  pg.types.setTypeParser(DATE, (v) => v);
  const ssl = /sslmode=require|supabase\.co|supabase\.com/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 10 });
  return {
    name: 'postgres',
    query: async (text, params) => (await pool.query(text, params)).rows,
    exec: (text) => pool.query(text),
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await fn(async (text, params) => (await client.query(text, params)).rows);
        await client.query('commit');
        return result;
      } catch (e) {
        await client.query('rollback');
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite() {
  const { PGlite, types } = require('@electric-sql/pglite');
  const { citext } = require('@electric-sql/pglite/contrib/citext');
  const dir = process.env.PGLITE_DIR || path.join(__dirname, '..', '.data', 'pglite');
  if (!dir.startsWith('memory://')) fs.mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir.startsWith('memory://') ? undefined : dir, {
    extensions: { citext },
    parsers: { [types.NUMERIC]: (v) => (v === null ? null : Number(v)), [types.INT8]: (v) => (v === null ? null : Number(v)), [types.DATE]: (v) => v },
  });
  // PGlite runs one statement at a time, so transactions are serialized through this queue.
  let queue = Promise.resolve();
  const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };
  return {
    name: 'pglite',
    query: (text, params) => serial(async () => (await db.query(text, params)).rows),
    exec: (text) => serial(() => db.exec(text)),
    tx: (fn) => serial(() => db.transaction(async (t) => fn(async (text, params) => (await t.query(text, params)).rows))),
    close: () => db.close(),
  };
}

async function init() {
  engine = process.env.DATABASE_URL ? await openPg() : await openPglite();
  const exists = await engine.query("select to_regclass('public.users') as t");
  if (!exists[0].t) {
    await engine.exec(fs.readFileSync(SCHEMA, 'utf8'));
    await require('../db/seed').seed({ query: engine.query, tx: engine.tx });
  }
  // Updates for databases created by an older version of schema.sql (safe to run every time).
  await engine.query("alter type payment_method add value if not exists 'cod'");
  await engine.query('alter table password_resets add column if not exists code_hash text');
  await engine.query('alter table password_resets add column if not exists channel text');
  await engine.query('alter table password_resets add column if not exists attempts integer not null default 0');
  return engine;
}

function connect() {
  if (!ready) ready = init();
  return ready;
}

const query = async (text, params) => (await connect()).query(text, params);
const one = async (text, params) => (await query(text, params))[0] || null;
const tx = async (fn) => (await connect()).tx(fn);
const close = async () => { if (ready) { const e = await ready; ready = null; await e.close(); } };

module.exports = { connect, query, one, tx, close, engineName: () => (engine ? engine.name : null) };
