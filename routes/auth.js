// Account & access: register (UC-01), log in (UC-02 / SD-1), log out (UC-03), reset password (UC-48 / BR-13).
const router = require('../lib/router')();
const store = require('../data/store');
const { setFlash, PORTAL_FOR_ROLE } = require('../middleware/locals');
const { safeNext } = require('../middleware/auth');
const { ACCOUNT_TYPES, DEFAULT_ACCOUNT_TYPE, ACCOUNT_TYPE_VALUES, MAKER_TYPE_OPTIONS } = require('../lib/accounts');

const AUTH = { layout: 'layouts/auth' };
const pickType = (v) => (ACCOUNT_TYPE_VALUES.includes(v) ? v : DEFAULT_ACCOUNT_TYPE);

// Messages exactly as in SD-1.
const MSG_BAD_LOGIN = 'The email/phone or password is incorrect.';
const MSG_NOT_ACTIVE = 'This account is not active. Please contact Aseel support.';

function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.id;
      return req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

// ---------- Log in ----------
router.get('/login', (req, res) => {
  if (req.user) return res.redirect(res.locals.portalUrl);
  return res.render('pages/login', Object.assign({}, AUTH, {
    title: 'Log in', accountTypes: ACCOUNT_TYPES, form: { as: pickType(req.query.as), contact: '' },
    next: safeNext(req.query.next || ''), error: null, errorKind: null,
  }));
});

router.post('/login', async (req, res) => {
  const form = { as: pickType(req.body.as), contact: String(req.body.contact || '').trim() };
  const nextUrl = req.body.next ? safeNext(req.body.next) : '';
  const fail = (status, error, errorKind) => res.status(status).render('pages/login', Object.assign({}, AUTH, {
    title: 'Log in', accountTypes: ACCOUNT_TYPES, form, next: nextUrl, error, errorKind,
  }));

  if (!form.contact || !req.body.password) return fail(422, 'Please enter your email or phone and your password.', 'missing');
  const user = await store.findUserByContact(form.contact);
  if (!user || !store.checkPassword(user, req.body.password)) return fail(401, MSG_BAD_LOGIN, 'credentials');
  if (user.status === 'declined' || user.status === 'suspended') return fail(403, MSG_NOT_ACTIVE, user.status);

  await startSession(req, user);
  // BR-08: makers and funders wait on the "Account pending" page until the Admin approves them.
  if ((user.role === 'maker' || user.role === 'funder') && user.status === 'pending') return res.redirect('/account-pending');
  return res.redirect(nextUrl && nextUrl !== '/' ? nextUrl : PORTAL_FOR_ROLE[user.role]);
});

// ---------- Log out (UC-03) ----------
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('aseel.sid');
    return res.redirect('/');
  });
});

// ---------- Create account (UC-01, AD-1) ----------
async function registerView(res, form, errors, status) {
  return res.status(status || 200).render('pages/register', Object.assign({}, AUTH, {
    title: 'Create account', sideQuote: 'Join the makers, buyers and supporters of heritage.', accountTypes: ACCOUNT_TYPES, makerTypes: MAKER_TYPE_OPTIONS,
    crafts: (await store.listCategories()).map((c) => c.name), minPassword: store.MIN_PASSWORD_LENGTH, form, errors,
  }));
}

router.get('/register', async (req, res) => {
  if (req.user) return res.redirect(res.locals.portalUrl);
  return registerView(res, { role: pickType(req.query.role), full_name: '', contact: '', craft: '', maker_type: '', city: '', onboarding_support: false, agree: false }, {});
});

router.post('/register', async (req, res) => {
  const b = req.body;
  const form = {
    role: pickType(b.role), full_name: String(b.full_name || '').trim(), contact: String(b.contact || '').trim(),
    craft: String(b.craft || ''), maker_type: String(b.maker_type || ''), city: String(b.city || '').trim(),
    onboarding_support: b.onboarding_support === '1', agree: b.agree === '1',
  };
  const errors = {};
  if (!ACCOUNT_TYPE_VALUES.includes(b.role)) errors.role = 'Please choose an account type.';
  if (form.full_name.length < 2) errors.full_name = 'Please enter your full name.';
  if (!store.isEmail(form.contact) && !store.isPhone(form.contact)) errors.contact = 'Enter a valid email address or phone number.';
  else if (await store.findUserByContact(form.contact)) errors.contact = 'An account with this email or phone already exists. Try logging in.';
  if (String(b.password || '').length < store.MIN_PASSWORD_LENGTH) errors.password = 'Use at least ' + store.MIN_PASSWORD_LENGTH + ' characters.';
  else if (b.password !== b.confirm) errors.confirm = 'The two passwords do not match.';
  if (form.role === 'maker') {
    if (!(await store.listCategories()).some((c) => c.name === form.craft)) errors.craft = 'Please choose your craft.';
    if (!MAKER_TYPE_OPTIONS.some((m) => m.value === form.maker_type)) errors.maker_type = 'Please tell us what kind of maker you are.';
    if (form.city.length < 2) errors.city = 'Please enter your city.';
  }
  if (!form.agree) errors.agree = 'You need to accept the Terms of Service and Privacy Policy.';
  if (Object.keys(errors).length) return registerView(res, form, errors, 422);

  const user = await store.createUser({
    role: form.role, full_name: form.full_name, contact: form.contact, password: b.password,
    maker: form.role === 'maker' ? { maker_type: form.maker_type, craft: form.craft, city: form.city } : null,
    onboarding_support: form.onboarding_support,
  });
  await startSession(req, user);
  if (user.status === 'pending') return res.redirect('/account-pending');
  setFlash(req, 'success', 'Welcome to Aseel, ' + user.full_name.split(' ')[0] + '! Your account is ready.');
  return res.redirect(PORTAL_FOR_ROLE[user.role]);
});

// ---------- Account pending (SD-1, BR-08) ----------
router.get('/account-pending', async (req, res) => {
  if (!req.user) return res.redirect('/login');
  if (req.user.status !== 'pending') return res.redirect(res.locals.portalUrl);
  const onboarding = (await store.getAccessibility(req.user.id)).onboarding_support;
  return res.render('pages/account-pending', Object.assign({}, AUTH, { title: 'Account pending', onboarding }));
});

// ---------- Forgot password (UC-48) ----------
router.get('/forgot-password', (req, res) => {
  res.render('pages/forgot-password', Object.assign({}, AUTH, {
    title: 'Forgot password', form: { contact: '' }, sent: false, devLink: null, error: null, linkMinutes: store.RESET_LINK_MINUTES,
  }));
});

router.post('/forgot-password', async (req, res) => {
  const contact = String(req.body.contact || '').trim();
  const base = { title: 'Forgot password', form: { contact }, linkMinutes: store.RESET_LINK_MINUTES };
  if (!store.isEmail(contact) && !store.isPhone(contact)) {
    return res.status(422).render('pages/forgot-password', Object.assign({}, AUTH, base, { sent: false, devLink: null, error: 'Enter the email address or phone number of your account.' }));
  }
  const user = await store.findUserByContact(contact);
  let devLink = null;
  if (user && user.status !== 'declined') {
    const token = await store.createPasswordReset(user.id);
    // Demo mode (System Design §6 item 4): the link is shown on screen instead of being emailed.
    if (store.site.demo.showResetLinkOnScreen) devLink = '/reset-password/' + token;
  }
  // The same answer is given whether or not the account exists.
  return res.render('pages/forgot-password', Object.assign({}, AUTH, base, { sent: true, devLink, error: null }));
});

// ---------- New password (UC-48, BR-13: single use, one hour) ----------
router.get('/reset-password/:token', async (req, res) => {
  const valid = !!(await store.findValidReset(req.params.token));
  res.status(valid ? 200 : 410).render('pages/reset-password', Object.assign({}, AUTH, {
    title: 'New password', token: req.params.token, valid, errors: {}, minPassword: store.MIN_PASSWORD_LENGTH,
  }));
});

router.post('/reset-password/:token', async (req, res) => {
  const { token } = req.params;
  const view = (status, valid, errors) => res.status(status).render('pages/reset-password', Object.assign({}, AUTH, {
    title: 'New password', token, valid, errors, minPassword: store.MIN_PASSWORD_LENGTH,
  }));
  if (!(await store.findValidReset(token))) return view(410, false, {});
  const errors = {};
  if (String(req.body.password || '').length < store.MIN_PASSWORD_LENGTH) errors.password = 'Use at least ' + store.MIN_PASSWORD_LENGTH + ' characters.';
  else if (req.body.password !== req.body.confirm) errors.confirm = 'The two passwords do not match.';
  if (Object.keys(errors).length) return view(422, true, errors);
  if (!(await store.resetPassword(token, req.body.password))) return view(410, false, {});
  setFlash(req, 'success', 'Your password was changed. You can now log in with your new password.');
  return res.redirect('/login');
});

module.exports = router;
