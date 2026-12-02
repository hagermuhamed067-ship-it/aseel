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

Card, wallet and Fawry payments are simulated, as the System Design describes.

## Cash on delivery

Buyers can choose **Cash on delivery** when every piece in the cart comes from one maker (one parcel, one courier collecting the cash).
The maker ships the order before it is paid. When the courier delivers, the admin presses **Delivered · EGP … collected** in
*Orders*: the order becomes paid and the maker's payout is created, as for any order. If the buyer refuses the parcel, **Buyer refused**
cancels the order and puts the pieces back in stock.

## Forgot password: code by SMS or email

The user types their email or phone number and gets a **6-digit code**: by email if they typed an email, by SMS if they typed a phone
number. The code works once, for 10 minutes, only in the browser that asked for it; five wrong codes lock it, and a new code can be
asked for once a minute. Only hashes of the code are stored.

To really send the codes, set these in `.env` (see [`.env.example`](.env.example)) and start with `node --env-file=.env server.js`:

| To send | Settings |
|---|---|
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (any SMTP server, e.g. Gmail with an app password) |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (Twilio) |

Without them the site runs in demo mode: the code is shown on the screen and written to the server log.

## New messages reach the team

Every Contact Us message and every damaged-piece report is saved (admin → Content & revenue → Contact Us messages) and,
when the email settings above are filled in, also emailed to `contact.email` in `data/mock/site.js`. Pressing Reply in
that email answers the sender. Set `TEAM_SMS_TO` to also get a short SMS through Twilio. A mail problem never stops the
message from being saved.
