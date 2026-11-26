// Access rules for pages that need a logged-in user (NFR-02: role-based access to every portal).
const { setFlash } = require('./locals');

function requireLogin(req, res, next) {
  if (req.user) return next();
  setFlash(req, 'error', 'Please log in to continue.');
  const back = req.method === 'GET' ? req.originalUrl : (req.get('Referer') || '/');
  return res.redirect('/login?next=' + encodeURIComponent(safeNext(back)));
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return requireLogin(req, res, next);
    if (req.user.role !== role) {
      setFlash(req, 'error', 'This part of Aseel is for ' + (role === 'buyer' ? 'buyer' : role) + ' accounts.');
      return res.redirect(req.get('Referer') || '/');
    }
    return next();
  };
}

// A portal page: the right role AND an approved account (BR-08 — pending makers and funders wait).
function requirePortal(role) {
  const check = requireRole(role);
  return (req, res, next) => check(req, res, () => {
    if (req.user.status === 'pending') return res.redirect('/account-pending');
    return next();
  });
}

// Only a path on this site is kept as the "next" address after login (no open redirects):
// the host is always dropped and a leading "//" is collapsed so it cannot point to another site.
function safeNext(url) {
  try {
    const u = new URL(String(url || '/'), 'http://aseel.local');
    return ('/' + u.pathname.replace(/^\/+/, '')) + u.search + u.hash;
  } catch (e) {
    return '/';
  }
}

module.exports = { requireLogin, requireRole, requirePortal, safeNext };
