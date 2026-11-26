// Investor / Micro-funder Dashboard — UC-32 .. UC-38. BR-05 (fixed 10%), BR-07 (one funder, only they confirm), BR-21 (listed only). AD-5, SD-4.
const router = require('../lib/router')();
const funding = require('../data/funding');
const { setFlash } = require('../middleware/locals');
const { requirePortal } = require('../middleware/auth');
const { MAKER_TYPE_PLURAL } = require('../lib/format');

const PORTAL = { layout: 'layouts/portal' };
const MAKER_TYPES = Object.keys(MAKER_TYPE_PLURAL);
router.use('/funder', requirePortal('funder'));

router.get('/funder', async (req, res) => {
  const makerType = MAKER_TYPES.includes(req.query.maker_type) ? req.query.maker_type : '';
  res.render('pages/funder-dashboard', Object.assign({}, PORTAL, {
    title: 'Funder dashboard', totals: await funding.funderTotals(req.user.id), applications: await funding.listedRequests(makerType),
    allListed: (await funding.listedRequests('')).length, makerType, makerTypes: MAKER_TYPES, R: funding.rules,
    awaitingTransfer: (await funding.funderInvestments(req.user.id)).filter((r) => r.status === 'approved'),
  }));
});

// A funder may open a listed application, one waiting for the maker's answer, or one they funded.
const canSee = (r, funderId) => r && (r.status === 'under_review' || r.status === 'info_requested' || r.funder_id === funderId);

router.get('/funder/applications/:id', async (req, res, next) => {
  const r = await funding.getRequest(req.params.id);
  if (!canSee(r, req.user.id)) return next();
  return res.render('pages/funder-review', Object.assign({}, PORTAL, {
    title: 'Application ' + r.request_number, r, record: await funding.trackRecord(r.maker_id), R: funding.rules, error: null,
  }));
});

router.post('/funder/applications/:id/decision', async (req, res) => {
  const decision = String(req.body.decision || '');
  const result = await funding.decide(req.user.id, req.params.id, decision, req.body.note);
  if (result.error) { setFlash(req, 'error', result.error); return res.redirect('/funder/applications/' + req.params.id); }
  const msg = {
    approve: 'You approved ' + result.request.request_number + ' for the full amount. Please transfer the money and confirm the transfer here.',
    info: 'Your question was sent to the maker. The application returns to the list when they answer.',
    reject: result.request.request_number + ' was marked as not funded.',
  }[decision];
  setFlash(req, 'success', msg);
  return res.redirect(decision === 'approve' ? '/funder/applications/' + req.params.id : '/funder');
});

router.post('/funder/applications/:id/disburse', async (req, res) => {
  const ok = await funding.confirmTransfer(req.user.id, req.params.id);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Transfer confirmed. The installment schedule starts one month from today.' : 'Only the funder who approved this application can confirm its transfer.');
  res.redirect(ok ? '/funder/investments' : '/funder');
});

router.get('/funder/investments', async (req, res) => {
  res.render('pages/funder-investments', Object.assign({}, PORTAL, {
    title: 'My investments', totals: await funding.funderTotals(req.user.id), investments: await funding.funderInvestments(req.user.id), R: funding.rules,
  }));
});

module.exports = router;
