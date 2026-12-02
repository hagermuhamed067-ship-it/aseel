// Account & access: register (UC-01), log in (UC-02 / SD-1), log out (UC-03), reset password (UC-48 / BR-13).
const router = require('../lib/router')();
const store = require('../data/store');
const crypto = require('crypto');
const notify = require('../lib/notify');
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

// ---------- Forgot password (UC-48, BR-13): a 6-digit code by SMS or email ----------
// The code goes to the channel the user typed: an email address gets an email, a phone number gets an SMS.
// The same screens are shown whether or not the account exists, so the page does not reveal who has an account.
const maskContact = (contact, channel) => {
  if (channel === 'email') { const [u, d] = contact.split('@'); return u.slice(0, 2) + '•••@' + d; }
  const p = store.normPhone(contact);
  return p.slice(0, 3) + '•'.repeat(Math.max(3, p.length - 5)) + p.slice(-2);
};

async function sendResetCode(req, contact) {
  const channel = store.isEmail(contact) ? 'email' : 'sms';
  const prev = req.session.reset;
  const state = { contact, channel, masked: maskContact(contact, channel), token: crypto.randomBytes(32).toString('hex'), demoCode: null };
  const user = await store.findUserByContact(contact);
  let wait = 0;
  let failed = false;
  if (user && user.status !== 'declined') {
    const r = await store.createResetCode(user.id, channel);
    if (r.wait) wait = r.wait;
    else {
      state.token = r.token;
      const sent = await notify.sendResetCode({ channel, to: channel === 'email' ? user.email : user.phone, name: user.full_name, code: r.code, minutes: store.RESET_CODE_MINUTES });
      // Demo mode (System Design §6 item 4): with no SMS or email provider set up, the code is shown on the next screen.
      if (!sent.sent && sent.reason === 'not_configured' && store.site.demo.showResetCodeOnScreen) state.demoCode = r.code;
      if (!sent.sent && sent.reason === 'error') failed = true;
    }
  }
  req.session.reset = wait && prev && prev.contact === contact ? prev : state;
  return { wait, failed };
}

router.get('/forgot-password', (req, res) => {
  res.render('pages/forgot-password', Object.assign({}, AUTH, { title: 'Forgot password', form: { contact: '' }, error: null }));
});

router.post('/forgot-password', async (req, res) => {
  const contact = String(req.body.contact || '').trim();
  if (!store.isEmail(contact) && !store.isPhone(contact)) {
    return res.status(422).render('pages/forgot-password', Object.assign({}, AUTH, { title: 'Forgot password', form: { contact }, error: 'Enter the email address or phone number of your account.' }));
  }
  const r = await sendResetCode(req, contact);
  if (r.failed) setFlash(req, 'error', 'We could not send the code right now. Please try again in a minute.');
  else if (r.wait) setFlash(req, 'error', 'A code was sent less than a minute ago. You can ask for a new one in ' + r.wait + ' seconds.');
  return res.redirect('/reset-password');
});

router.post('/forgot-password/resend', async (req, res) => {
  const prev = req.session.reset;
  if (!prev) return res.redirect('/forgot-password');
  const r = await sendResetCode(req, prev.contact);
  setFlash(req, r.failed || r.wait ? 'error' : 'success', r.failed ? 'We could not send the code right now. Please try again in a minute.'
    : r.wait ? 'Please wait ' + r.wait + ' seconds before asking for a new code.' : 'A new code was sent to ' + prev.masked + '. The old code no longer works.');
  return res.redirect('/reset-password');
});

// ---------- Enter the code and the new password ----------
function resetView(req, res, errors, status) {
  const r = req.session.reset;
  return res.status(status || 200).render('pages/reset-password', Object.assign({}, AUTH, {
    title: 'New password', reset: r, errors, minPassword: store.MIN_PASSWORD_LENGTH, codeMinutes: store.RESET_CODE_MINUTES, resendSeconds: store.RESET_RESEND_SECONDS,
  }));
}

router.get('/reset-password', (req, res) => {
  if (!req.session.reset) return res.redirect('/forgot-password');
  return resetView(req, res, {});
});

router.post('/reset-password', async (req, res) => {
  const r = req.session.reset;
  if (!r) return res.redirect('/forgot-password');
  const code = String(req.body.code || '').replace(/\s/g, '');
  const errors = {};
  if (!/^\d{6}$/.test(code)) errors.code = 'Enter the 6-digit code we sent you.';
  if (String(req.body.password || '').length < store.MIN_PASSWORD_LENGTH) errors.password = 'Use at least ' + store.MIN_PASSWORD_LENGTH + ' characters.';
  else if (req.body.password !== req.body.confirm) errors.confirm = 'The two passwords do not match.';
  if (Object.keys(errors).length) return resetView(req, res, errors, 422);
  const result = await store.useResetCode(r.token, code, req.body.password);
  if (!result.ok) {
    errors.code = {
      wrong: 'This code is not correct. ' + result.left + ' ' + (result.left === 1 ? 'try' : 'tries') + ' left.',
      locked: 'Too many wrong codes. Ask for a new code.',
      expired: 'This code has expired or was already used. Ask for a new code.',
    }[result.error];
    return resetView(req, res, errors, 422);
  }
  delete req.session.reset;
  setFlash(req, 'success', 'Your password was changed. You can now log in with your new password.');
  return res.redirect('/login');
});

module.exports = router;
