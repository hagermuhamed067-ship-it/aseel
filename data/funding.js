// Micro-funding: the maker's request (UC-27 .. UC-30, UC-57), the Aseel check (UC-46), the funder's review,
// decision and transfer (UC-32 .. UC-38) — AD-5, SD-4, BR-05, BR-07, BR-20, BR-21.
const db = require('./db');
const store = require('./store');
const R = require('../lib/funding-rules');

const now = () => new Date().toISOString();
const byNewest = (k) => (a, b) => new Date(b[k] || 0) - new Date(a[k] || 0);

function nextRequestNumber() {
  const max = db.fundingRequests.reduce((m, r) => Math.max(m, parseInt(r.request_number.replace('FR-', ''), 10) || 0), 2000);
  return 'FR-' + (max + 1);
}

// A maker's track record on Aseel, shown to funders (UC-34) and the Aseel team.
function trackRecord(makerId) {
  const parcels = db.vendorOrders.filter((v) => v.maker_id === makerId);
  const delivered = parcels.filter((v) => v.status === 'delivered');
  const user = store.findUserById(makerId);
  const fundings = db.fundingRequests.filter((r) => r.maker_id === makerId);
  const lateInstallments = db.fundingInstallments.filter((i) => i.status === 'late' && fundings.some((r) => r.id === i.request_id)).length;
  return {
    member_since: user.created_at,
    products_listed: db.products.filter((p) => p.maker_id === makerId && p.status === 'published').length,
    parcels_delivered: delivered.length,
    sales_total: delivered.reduce((s, v) => s + v.maker_total, 0),
    rating: store.makerRating(makerId),
    fundings_repaid: fundings.filter((r) => r.status === 'repaid').length,
    late_installments: lateInstallments,
  };
}

function requestView(r) {
  R.markLate(db.fundingInstallments);
  const maker = store.findUserById(r.maker_id);
  const profile = store.getMakerProfile(r.maker_id);
  const funder = r.funder_id ? store.findUserById(r.funder_id) : null;
  const installments = db.fundingInstallments.filter((i) => i.request_id === r.id).sort((a, b) => a.installment_no - b.installment_no);
  const plan = R.repaymentPlan(r.amount, r.repayment_months);
  const paid = installments.filter((i) => i.status === 'paid');
  return Object.assign({}, r, {
    maker_name: maker.full_name, maker_type: profile.maker_type, maker_craft: profile.craft, maker_city: profile.city,
    funder_name: funder ? funder.full_name : null,
    plan, total_repayable: plan.total, installment_amount: plan.installment,
    documents: db.fundingDocuments.filter((d) => d.request_id === r.id),
    installments,
    repaid_so_far: R.round2(paid.reduce((s, i) => s + i.amount, 0)),
    installments_paid: paid.length,
    installments_late: installments.filter((i) => i.status === 'late').length,
    next_installment: installments.find((i) => i.status === 'scheduled' || i.status === 'late') || null,
    is_open: R.OPEN_STATUSES.includes(r.status),
  });
}
const getRequest = (id) => { const r = db.fundingRequests.find((x) => x.id === id); return r ? requestView(r) : null; };

// ---------- maker ----------
const makerRequests = (makerId) => db.fundingRequests.filter((r) => r.maker_id === makerId).sort(byNewest('submitted_at')).map(requestView);
const openRequest = (makerId) => makerRequests(makerId).find((r) => r.is_open) || null;

// Validation of UC-27 (EGP 2,000–50,000, 1–36 months, purpose, no open request).
function validateRequest(makerId, b) {
  const errors = {};
  const amount = Number(b.amount);
  const months = parseInt(b.repayment_months, 10);
  if (openRequest(makerId)) errors.form = 'You already have an open funding request. You can send a new one when it is closed.';
  if (!(amount >= R.MIN_AMOUNT && amount <= R.MAX_AMOUNT) || !Number.isInteger(amount)) errors.amount = 'Enter a whole amount between EGP ' + R.MIN_AMOUNT.toLocaleString('en-US') + ' and EGP ' + R.MAX_AMOUNT.toLocaleString('en-US') + '.';
  if (!(months >= R.MIN_MONTHS && months <= R.MAX_MONTHS)) errors.repayment_months = 'Choose between ' + R.MIN_MONTHS + ' and ' + R.MAX_MONTHS + ' months.';
  if (String(b.purpose || '').trim().length < 5) errors.purpose = 'Say in a few words what the money is for.';
  if (String(b.description || '').trim().length < 20) errors.description = 'Describe your plan (at least 20 characters), or record it by voice.';
  if (String(b.cost_breakdown || '').trim().length < 5) errors.cost_breakdown = 'List what you will buy and what it costs.';
  const now_ = Number(b.monthly_sales_now);
  const exp = Number(b.monthly_sales_expected);
  const margin = Number(b.expected_margin);
  if (!(now_ >= 0) || String(b.monthly_sales_now).trim() === '') errors.monthly_sales_now = 'Enter your monthly sales today (0 if none).';
  if (!(exp >= 0) || String(b.monthly_sales_expected).trim() === '') errors.monthly_sales_expected = 'Enter the monthly sales you expect after the funding.';
  if (!(margin > 0 && margin < 100)) errors.expected_margin = 'Enter your expected profit margin in percent (1–99).';
  return errors;
}

function submitRequest(makerId, b, { voiceNoteUrl, documents }) {
  const r = {
    id: db.newId('fr'), request_number: nextRequestNumber(), maker_id: makerId, funder_id: null,
    purpose: String(b.purpose).trim(), description: String(b.description).trim(), voice_note_url: voiceNoteUrl || null,
    amount: Number(b.amount), repayment_months: parseInt(b.repayment_months, 10), return_rate: R.RETURN_RATE,
    cost_breakdown: String(b.cost_breakdown).trim(), monthly_sales_now: Number(b.monthly_sales_now), monthly_sales_expected: Number(b.monthly_sales_expected),
    expected_margin: Math.round(Number(b.expected_margin) * 10) / 1000,
    status: 'submitted', decision_note: null, maker_reply: null,
    submitted_at: now(), decided_at: null, disbursed_at: null, created_at: now(),
  };
  db.fundingRequests.push(r);
  (documents || []).forEach((d) => db.fundingDocuments.push({ id: db.newId('fd'), request_id: r.id, file_url: d.file_url, file_name: d.file_name, uploaded_at: now() }));
  return r;
}

// UC-57: the maker answers the funder's question; the request goes back to the funders.
function answerQuestion(makerId, requestId, reply) {
  const r = db.fundingRequests.find((x) => x.id === requestId && x.maker_id === makerId);
  if (!r || r.status !== 'info_requested') return false;
  r.maker_reply = String(reply).trim();
  r.status = 'under_review';
  return true;
}

// ---------- funder (BR-21: only requests the Aseel team listed) ----------
function listedRequests(makerType) {
  return db.fundingRequests.filter((r) => r.status === 'under_review').map(requestView)
    .filter((r) => !makerType || r.maker_type === makerType).sort(byNewest('submitted_at'));
}
const funderInvestments = (funderId) => db.fundingRequests.filter((r) => r.funder_id === funderId).sort(byNewest('decided_at')).map(requestView);

function funderTotals(funderId) {
  const inv = funderInvestments(funderId).filter((r) => ['disbursed', 'repaying', 'repaid', 'defaulted'].includes(r.status));
  return {
    funded_total: inv.reduce((s, r) => s + r.amount, 0),
    returned_total: R.round2(inv.reduce((s, r) => s + r.repaid_so_far, 0)),
    expected_total: R.round2(inv.reduce((s, r) => s + r.total_repayable, 0)),
    expected_return: R.round2(inv.reduce((s, r) => s + r.plan.profit, 0)),
    active: inv.filter((r) => r.status === 'repaying' || r.status === 'disbursed').length,
    repaid: inv.filter((r) => r.status === 'repaid').length,
    late_installments: inv.reduce((s, r) => s + r.installments_late, 0),
    awaiting_transfer: funderInvestments(funderId).filter((r) => r.status === 'approved').length,
  };
}

// UC-35: approve the full amount (this funder is assigned), ask for more information, or reject.
function decide(funderId, requestId, decision, note) {
  const r = db.fundingRequests.find((x) => x.id === requestId);
  if (!r || r.status !== 'under_review') return { error: 'This application is no longer open for a decision.' };
  const n = String(note || '').trim() || null;
  if (decision === 'approve') Object.assign(r, { status: 'approved', funder_id: funderId, decision_note: n, decided_at: now() });
  else if (decision === 'info') {
    if (!n) return { error: 'Please write your question for the maker.' };
    Object.assign(r, { status: 'info_requested', decision_note: n, maker_reply: null, decided_at: now() });
  } else if (decision === 'reject') Object.assign(r, { status: 'rejected', decision_note: n, decided_at: now() });
  else return { error: 'Please choose a decision.' };
  return { request: r };
}

// UC-36 / UC-37: only the approving funder confirms the transfer (BR-07); the schedule starts one month later.
function confirmTransfer(funderId, requestId) {
  const r = db.fundingRequests.find((x) => x.id === requestId);
  if (!r || r.status !== 'approved' || r.funder_id !== funderId) return false;
  r.status = 'disbursed';
  r.disbursed_at = now();
  db.fundingInstallments.push(...R.buildInstallments(r, new Date(r.disbursed_at), db.newId));
  r.status = 'repaying';
  return true;
}

// ---------- Aseel team (UC-46) ----------
const allRequests = () => db.fundingRequests.slice().sort(byNewest('submitted_at')).map(requestView);
function adminCheck(requestId, action, note) {
  const r = db.fundingRequests.find((x) => x.id === requestId);
  if (!r || r.status !== 'submitted') return { error: 'This request has already been checked.' };
  if (action === 'list') Object.assign(r, { status: 'under_review' });
  else if (action === 'not_suitable') {
    if (!String(note || '').trim()) return { error: 'Please write a note for the maker.' };
    Object.assign(r, { status: 'rejected', decision_note: String(note).trim(), decided_at: now() });
  } else return { error: 'Please choose an action.' };
  return { request: r };
}

module.exports = {
  rules: R, trackRecord, getRequest, makerRequests, openRequest, validateRequest, submitRequest, answerQuestion,
  listedRequests, funderInvestments, funderTotals, decide, confirmTransfer, allRequests, adminCheck,
};
