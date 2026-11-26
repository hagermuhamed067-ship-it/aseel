# Aseel — heritage handmade marketplace

Graduation project: a C2C social e-commerce platform for heritage crafts, with micro-funding and a business incubator.
Node.js + Express + EJS, built from the Aseel **System Design** (UC / BR / NFR IDs in the code comments) and **Final Design**.

## Run

```bash
npm install
npm start          # http://localhost:3000
npm test           # all tests (about 5 seconds)
```

Demo accounts (password `Aseel@2026`): `salma@aseel.test` (buyer), `om.mohamed@aseel.test` (maker),
`karim@aseel.test` (funder), `admin@aseel.test` (admin). Declined test card: `4000 0000 0000 0002`.

## Structure

| Folder | What it holds |
|---|---|
| `data/mock/` | Mock data, one file per table |
| `data/db.js` | Builds the in-memory tables from the mock data |
| `data/*.js` | The only data access (store, orders, funding, lessons, admin) — replace these to connect the real database |
| `lib/` | Business rules: pricing (BR-01/02), orders (BR-11…19), funding (BR-05/06), formatting, uploads |
| `routes/` | Express routes per area: auth, site, shop, buyer, artisan, funder, admin, accessibility |
| `views/` | `layouts/` (main, auth, portal), `partials/`, `pages/` |
| `public/` | CSS, JavaScript, images, fonts, the 360° room |
| `tests/` | `node:test` tests: business rules plus every page and flow |

Data lives in memory and resets when the server restarts. Payments, wallet requests and reset emails are simulated, as the System Design describes.
