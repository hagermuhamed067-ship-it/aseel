# Aseel — heritage handmade marketplace

Graduation project: a C2C social e-commerce platform for heritage crafts, with micro-funding and a business incubator.
Node.js + Express + EJS + PostgreSQL, built from the Aseel **System Design** (UC / BR / NFR IDs in the code comments) and **Final Design**.

## Run

```bash
npm install
npm start          # http://localhost:3000 — creates the database and demo data on first start
npm test           # all tests (each test file uses its own in-memory database)
npm run db:reset   # delete all data and load the demo data again
```

Demo accounts (password `Aseel@2026`): `salma@aseel.test` (buyer), `om.mohamed@aseel.test` (maker),
`karim@aseel.test` (funder), `admin@aseel.test` (admin). Declined test card: `4000 0000 0000 0002`.

## Database

PostgreSQL schema in [`db/schema.sql`](db/schema.sql), built from the ERD of the System Design: the same 25 tables, keys and enum
types. Fees, buyer prices, order and payout totals and repayment amounts are generated columns, and the fee rate comes from the
maker type through triggers (NFR-03). Checkout, cancellation and delivery run in one transaction.

| Setting | Database used |
|---|---|
| no `DATABASE_URL` (default) | **PGlite** — real PostgreSQL inside Node, saved in `.data/pglite` (nothing to install) |
| `DATABASE_URL=postgres://…` | Any PostgreSQL 13+ or **Supabase** — same code, same schema |

See [`.env.example`](.env.example). The demo data comes from `data/mock/` (built by `db/mock-dataset.js`, loaded by `db/seed.js`);
demo records get stable uuids from their mock ids (`db/ids.js`).

## Structure

| Folder | What it holds |
|---|---|
| `db/` | Schema, demo dataset builder, seed, reset |
| `data/mock/` | Demo data, one file per table |
| `data/*.js` | The only data access (store, orders, funding, lessons, admin) — async SQL |
| `lib/` | Database connection (`sql.js`), business rules (pricing, orders, funding), formatting, uploads, async router |
| `routes/` | Express routes per area: auth, site, shop, buyer, artisan, funder, admin, accessibility |
| `views/` | `layouts/` (main, auth, portal), `partials/`, `pages/` |
| `public/` | CSS, JavaScript, images, fonts, the 360° room |
| `tests/` | `node:test` tests: business rules, database rules, and every page and flow |

Payments, wallet requests and reset emails are simulated, as the System Design describes.
