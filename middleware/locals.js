// Values every template needs: the logged-in user, cart count, accessibility settings, flash message and helpers.
const store = require('../data/store');
const format = require('../lib/format');
const { FEE_RATES } = require('../lib/pricing');

const PORTAL_FOR_ROLE = Object.freeze({ buyer: '/account', maker: '/artisan', funder: '/funder', admin: '/admin' });

async function locals(req, res, next) {
  try {
    const sessionUser = req.session.userId ? await store.findUserById(req.session.userId) : null;
    // A user who was suspended or declined while logged in loses the session.
    if (req.session.userId && (!sessionUser || ['suspended', 'declined'].includes(sessionUser.status))) {
      delete req.session.userId;
    }
    const user = req.session.userId ? store.publicUser(sessionUser) : null;
    req.user = user;

    res.locals.user = user;
    res.locals.portalUrl = user ? PORTAL_FOR_ROLE[user.role] : '/login';
    res.locals.cartCount = user && user.role === 'buyer' ? await store.cartCount(user.id) : 0;
    // Logged-in users get their saved settings (UC-04); visitors' settings live in the browser (a11y.js).
    res.locals.a11y = user ? await store.getAccessibility(user.id) : null;
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    res.locals.site = store.site;
    res.locals.currentPath = req.path;
    res.locals.feeRates = FEE_RATES;
    res.locals.title = '';
    res.locals.pageScripts = [];
    Object.assign(res.locals, format);
    next();
  } catch (e) {
    next(e);
  }
}

function setFlash(req, type, text) {
  req.session.flash = { type, text };
}

module.exports = { locals, setFlash, PORTAL_FOR_ROLE };
