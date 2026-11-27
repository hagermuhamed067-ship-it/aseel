// Accessibility settings (UC-04, UC-05): the settings page and the save endpoint used by the page and by the toolbar.
// Logged-in users' settings are saved to their account (accessibility_settings); visitors' settings stay in their browser.
const router = require('../lib/router')();
const store = require('../data/store');
const { setFlash } = require('../middleware/locals');
const { uid } = require('../db/ids');

// Same values as the TextSize enum and the reading-speed slider.
const TEXT_SIZES = ['small', 'default', 'large', 'extra_large'];
const SPEEDS = [0.75, 1, 1.25, 1.5];
const TOGGLES = ['high_contrast', 'read_aloud', 'voice_commands', 'keyboard_navigation'];
const PORTAL_ROLES = ['buyer', 'maker', 'funder', 'admin'];   // logged-in users see it inside their portal

router.get('/accessibility', async (req, res) => {
  const portal = req.user && PORTAL_ROLES.includes(req.user.role) && req.user.status === 'active';
  const preview = (await store.getPublishedProduct(uid(store.site.accessibility.previewProductId))) || (await store.listPublishedProducts())[0] || null;
  res.render('pages/accessibility', Object.assign(portal ? { layout: 'layouts/portal' } : {}, {
    title: 'Accessibility settings', layoutName: portal ? 'portal' : 'main',
    settings: req.user ? await store.getAccessibility(req.user.id) : null,
    textSizes: TEXT_SIZES, speeds: SPEEDS, preview,
  }));
});

// JSON from the toolbar / page script, or a normal form post from the page (works without JavaScript).
router.post('/accessibility', async (req, res) => {
  const isJson = req.is('application/json');
  if (!req.user) {
    if (isJson) return res.status(401).json({ ok: false });
    setFlash(req, 'error', 'Log in to save your settings to your account. As a visitor, your choices are kept in this browser.');
    return res.redirect('/accessibility');
  }
  const b = req.body || {};
  const values = {};
  if (TEXT_SIZES.includes(b.text_size)) values.text_size = b.text_size;
  if (SPEEDS.includes(Number(b.reading_speed))) values.reading_speed = Number(b.reading_speed);
  if (isJson) {
    // onboarding_support (chosen at sign-up) can be changed from scripts; the page form does not show it.
    TOGGLES.concat('onboarding_support').forEach((k) => { if (typeof b[k] === 'boolean') values[k] = b[k]; });
  } else {
    // An unticked checkbox is not sent, so every toggle of the form is set explicitly.
    TOGGLES.forEach((k) => { values[k] = b[k] === '1'; });
  }
  const saved = await store.saveAccessibility(req.user.id, values);
  if (isJson) return res.json({ ok: true, settings: saved });
  setFlash(req, 'success', 'Your accessibility settings were saved to your account.');
  return res.redirect('/accessibility');
});

module.exports = router;
