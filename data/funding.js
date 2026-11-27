// Micro-funding — PostgreSQL: the maker's request (UC-27 .. UC-30, UC-57), the Aseel check (UC-46), the funder's review,
// decision and transfer (UC-32 .. UC-38). AD-5, SD-4, BR-05, BR-07, BR-20, BR-21.
// Total repayable and the installment amount are generated columns in the database.
const sql = require('../lib/sql');
const store = require('./store');
const R = require('../lib/funding-rules');

const { isUuid } = store;
const markLate = () => sql.query("update funding_installments set status = 'late' where status = 'scheduled' and due_date < current_date");

// A maker's track record on Aseel, shown to funders (UC-34) and the Aseel team.
async function trackRecord(makerId) {
  const r = await sql.one(`select u.created_at as member_since,
      (select count(*) from products p where p.maker_id = u.id and p.status = 'published') as products_listed,
      (select count(*) from vendor_orders v where v.maker_id = u.id and v.status = 'delivered') as parcels_delivered,
      (select coalesce(sum(v.maker_total), 0) from vendor_orders v where v.maker_id = u.id and v.status = 'delivered') as sales_total,
      (select count(*) from funding_requests f where f.maker_id = u.id and f.status = 'repaid') as fundings_repaid,
      (select count(*) from funding_installments i join funding_requests f on f.id = i.request_id where f.maker_id = u.id and i.status = 'late') as late_installments
    from users u where u.id = $1`, [makerId]);
  return Object.assign(r, { rating: await store.makerRating(makerId) });
}

const REQUEST_SELECT = `select r.*, u.full_name as maker_name, mp.maker_type, mp.craft as maker_craft, mp.city as maker_city, f.full_name as funder_name
  from funding_requests r join users u on u.id = r.maker_id join maker_profiles mp on mp.user_id = r.maker_id left join users f on f.id = r.funder_id`;

async function views(rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const installments = await sql.query('select * from funding_installments where request_id = any($1::uuid[]) order by installment_no', [ids]);
  const documents = await sql.query('select * from funding_documents where request_id = any($1::uuid[]) order by uploaded_at', [ids]);
  return rows.map((r) => {
    const inst = installments.filter((i) => i.request_id === r.id);
    const paid = inst.filter((i) => i.status === 'paid');
    const plan = R.repaymentPlan(r.amount, r.repayment_months);
    return Object.assign(r, {
      plan, documents: documents.filter((d) => d.request_id === r.id), installments: inst,
      repaid_so_far: R.round2(paid.reduce((s, i) => s + i.amount, 0)),
      installments_paid: paid.length,
      installments_late: inst.filter((i) => i.status === 'late').length,
      next_installment: inst.find((i) => i.status === 'scheduled' || i.status === 'late') || null,
      is_open: R.OPEN_STATUSES.includes(r.status),
    });
  });
}
async function list(where, params, order) {
  await markLate();
  return views(await sql.query(REQUEST_SELECT + ' ' + where + ' order by ' + (order || 'r.submitted_at desc nulls last'), params || []));
}
const getRequest = async (id) => (isUuid(id) ? (await list('where r.id = $1', [id]))[0] || null : null);

// ---------- maker ----------
const makerRequests = (makerId) => list('where r.maker_id = $1', [makerId]);
const openRequest = async (makerId) => (await makerRequests(makerId)).find((r) => r.is_open) || null;

// Validation of UC-27 (EGP 2,000–50,000, 1–36 months, purpose, no open request — BR-20).
async function validateRequest(makerId, b) {
  const errors = {};
  const amount = Number(b.amount);
  const months = parseInt(b.repayment_months, 10);
  if (await openRequest(makerId)) errors.form = 'You already have an open funding request. You can send a new one when it is closed.';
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

async function submitRequest(makerId, b, { voiceNoteUrl, documents }) {
  return sql.tx(async (q) => {
    const [{ max }] = await q("select coalesce(max(substring(request_number from 4)::int), 2000) as max from funding_requests where request_number ~ '^FR-[0-9]+$'");
    const [r] = await q(`insert into funding_requests (request_number, maker_id, purpose, description, voice_note_url, amount, repayment_months, return_rate,
                           cost_breakdown, monthly_sales_now, monthly_sales_expected, expected_margin, status, submitted_at)
                         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'submitted', now()) returning *`,
    ['FR-' + (Number(max) + 1), makerId, String(b.purpose).trim(), String(b.description).trim(), voiceNoteUrl || null, Number(b.amount), parseInt(b.repayment_months, 10), R.RETURN_RATE,
      String(b.cost_breakdown).trim(), Number(b.monthly_sales_now), Number(b.monthly_sales_expected), Math.round(Number(b.expected_margin) * 10) / 1000]);
    for (const d of documents || []) await q('insert into funding_documents (request_id, file_url, file_name) values ($1, $2, $3)', [r.id, d.file_url, d.file_name]);
    return r;
  });
}

// UC-57: the maker answers the funder's question; the request goes back to the funders.
async function answerQuestion(makerId, requestId, reply) {
  if (!isUuid(requestId)) return false;
  return !!(await sql.one("update funding_requests set maker_reply = $3, status = 'under_review' where id = $1 and maker_id = $2 and status = 'info_requested' returning id",
    [requestId, makerId, String(reply).trim()]));
}

// ---------- funder (BR-21: only requests the Aseel team listed) ----------
const listedRequests = (makerType) => (makerType ? list("where r.status = 'under_review' and mp.maker_type = $1", [makerType]) : list("where r.status = 'under_review'"));
const funderInvestments = (funderId) => list("where r.funder_id = $1 and r.status <> 'rejected'", [funderId], 'r.decided_at desc nulls last');

async function funderTotals(funderId) {
  const all = await funderInvestments(funderId);
  const inv = all.filter((r) => ['disbursed', 'repaying', 'repaid', 'defaulted'].includes(r.status));
  return {
    makers: new Set(all.map((r) => r.maker_id)).size,
    funded_total: inv.reduce((s, r) => s + r.amount, 0),
    returned_total: R.round2(inv.reduce((s, r) => s + r.repaid_so_far, 0)),
    expected_total: R.round2(inv.reduce((s, r) => s + r.total_repayable, 0)),
    expected_return: R.round2(inv.reduce((s, r) => s + r.plan.profit, 0)),
    active: inv.filter((r) => r.status === 'repaying' || r.status === 'disbursed').length,
    repaid: inv.filter((r) => r.status === 'repaid').length,
    late_installments: inv.reduce((s, r) => s + r.installments_late, 0),
    awaiting_transfer: all.filter((r) => r.status === 'approved').length,
  };
}

// UC-35: approve the full amount (this funder is assigned), ask for more information, or reject.
async function decide(funderId, requestId, decision, note) {
  if (!isUuid(requestId)) return { error: 'This application is no longer open for a decision.' };
  const n = String(note || '').trim() || null;
  if (decision === 'info' && !n) return { error: 'Please write your question for the maker.' };
  if (!['approve', 'info', 'reject'].includes(decision)) return { error: 'Please choose a decision.' };
  const set = {
    approve: "status = 'approved', funder_id = $2, decision_note = $3, decided_at = now()",
    info: "status = 'info_requested', decision_note = $3, maker_reply = null, decided_at = now()",
    reject: "status = 'rejected', decision_note = $3, decided_at = now()",
  }[decision];
  const r = await sql.one("update funding_requests set " + set + " where id = $1 and status = 'under_review' and $2::uuid is not null returning *", [requestId, funderId, n]);
  return r ? { request: r } : { error: 'This application is no longer open for a decision.' };
}

// UC-36 / UC-37: only the approving funder confirms the transfer (BR-07); the schedule starts one month later.
async function confirmTransfer(funderId, requestId) {
  if (!isUuid(requestId)) return false;
  return sql.tx(async (q) => {
    const [r] = await q("update funding_requests set status = 'disbursed', disbursed_at = now() where id = $1 and status = 'approved' and funder_id = $2 returning *", [requestId, funderId]);
    if (!r) return false;
    let n = 0;
    for (const i of R.buildInstallments(r, new Date(r.disbursed_at), () => 'x' + n++)) {
      await q('insert into funding_installments (request_id, installment_no, due_date, amount) values ($1, $2, $3, $4)', [r.id, i.installment_no, i.due_date, i.amount]);
    }
    await q("update funding_requests set status = 'repaying' where id = $1", [r.id]);
    return true;
  });
}

// ---------- Aseel team (UC-46) ----------
const allRequests = () => list('');
async function adminCheck(requestId, action, note) {
  if (!isUuid(requestId)) return { error: 'This request has already been checked.' };
  if (action === 'not_suitable' && !String(note || '').trim()) return { error: 'Please write a note for the maker.' };
  if (action !== 'list' && action !== 'not_suitable') return { error: 'Please choose an action.' };
  const r = action === 'list'
    ? await sql.one("update funding_requests set status = 'under_review' where id = $1 and status = 'submitted' returning *", [requestId])
    : await sql.one("update funding_requests set status = 'rejected', decision_note = $2, decided_at = now() where id = $1 and status = 'submitted' returning *", [requestId, String(note).trim()]);
  return r ? { request: r } : { error: 'This request has already been checked.' };
}

module.exports = {
  rules: R, trackRecord, getRequest, makerRequests, openRequest, validateRequest, submitRequest, answerQuestion,
  listedRequests, funderInvestments, funderTotals, decide, confirmTransfer, allRequests, adminCheck,
};
