// Aseel — Express + EJS server. Data lives in PostgreSQL (lib/sql.js: PGlite locally, or DATABASE_URL); data/*.js hold the queries.
const path = require('path');
const express = require('express');
const session = require('express-session');
const expressLayouts = require('express-ejs-layouts');
const { locals } = require('./middleware/locals');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/main');
app.set('layout extractScripts', true);

// redirect: false — /exhibition is a page, even though public/exhibition holds the 360° room files.
app.use(express.static(path.join(__dirname, 'public'), { redirect: false }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  name: 'aseel.sid',
  secret: process.env.SESSION_SECRET || 'aseel-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
}));
app.use(locals);

app.use(require('./routes/auth'));
app.use(require('./routes/site'));
app.use(require('./routes/shop'));
app.use(require('./routes/buyer'));
app.use(require('./routes/artisan'));
app.use(require('./routes/funder'));
app.use(require('./routes/admin'));
app.use(require('./routes/portals'));

app.use((req, res) => {
  res.status(404).render('pages/not-found', { title: 'Page not found' });
});

app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).render('pages/not-found', { title: 'Something went wrong', serverError: true });
});

// `npm start` runs the server (after the database is ready); the tests import the app and start it on a free port themselves.
if (require.main === module) {
  require('./lib/sql').connect().then(() => {
    app.listen(PORT, () => console.log('Aseel is running on http://localhost:' + PORT + ' (database: ' + require('./lib/sql').engineName() + ')'));
  }).catch((e) => { console.error('Could not open the database:', e); process.exit(1); });
}

module.exports = app;
