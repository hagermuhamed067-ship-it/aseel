// Micro-funding rules (BR-05, BR-06, BR-07, BR-20, BR-21).
const RETURN_RATE = 0.10;                 // fixed 10% return
const MIN_AMOUNT = 2000;
const MAX_AMOUNT = 50000;
const MIN_MONTHS = 1;
const MAX_MONTHS = 36;
// A maker may have only one open request (BR-20). Closed: rejected (not funded), repaid, defaulted.
const OPEN_STATUSES = ['draft', 'submitted', 'under_review', 'info_requested', 'approved', 'disbursed', 'repaying'];

const round2 = (v) => Math.round(v * 100) / 100;

// UC-28: total = amount × 1.10; monthly installment = total ÷ months rounded to the pound; the last absorbs the difference.
function repaymentPlan(amount, months) {
  const a = Number(amount);
  const m = parseInt(months, 10);
  const total = round2(a * (1 + RETURN_RATE));
  const installment = Math.round(total / m);
  const last = round2(total - installment * (m - 1));
  const amounts = Array.from({ length: m }, (_, i) => (i === m - 1 ? last : installment));
  return { amount: a, months: m, return_rate: RETURN_RATE, total, profit: round2(total - a), installment, last, amounts };
}

function addMonths(date, n) {
  const d = new Date(date);
  const day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if (d.getDate() !== day) d.setDate(0);   // e.g. 31 Jan + 1 month → 28/29 Feb
  return d;
}

// UC-37: monthly installments starting one month after the transfer.
function buildInstallments(request, disbursedAt, newId) {
  const plan = repaymentPlan(request.amount, request.repayment_months);
  return plan.amounts.map((amt, i) => ({
    id: newId('fi'), request_id: request.id, installment_no: i + 1,
    due_date: addMonths(disbursedAt, i + 1).toISOString().slice(0, 10),
    amount: amt, status: 'scheduled', paid_at: null, payout_id: null,
  }));
}

// BR-06: scheduled installments past their due date become late.
function markLate(installments, asOf = new Date()) {
  const today = new Date(asOf).toISOString().slice(0, 10);
  installments.forEach((i) => { if (i.status === 'scheduled' && i.due_date < today) i.status = 'late'; });
}

// UC-44 / BR-06: collect due installments from a new payout — oldest first, whole installments only.
// `tables` = { fundingRequests, fundingInstallments }. Returns the amount collected.
function collectDueInstallments(tables, payout, asOf = new Date()) {
  const today = new Date(asOf).toISOString().slice(0, 10);
  const requests = tables.fundingRequests.filter((r) => r.maker_id === payout.maker_id && r.status === 'repaying');
  let remaining = Number(payout.gross_amount);
  let collected = 0;
  requests.forEach((r) => {
    markLate(tables.fundingInstallments.filter((i) => i.request_id === r.id), asOf);
    const due = tables.fundingInstallments
      .filter((i) => i.request_id === r.id && (i.status === 'late' || (i.status === 'scheduled' && i.due_date <= today)))
      .sort((a, b) => a.installment_no - b.installment_no);
    for (const inst of due) {
      if (inst.amount > remaining) break;    // too large: waits for a later payout
      inst.status = 'paid';
      inst.paid_at = new Date(asOf).toISOString();
      inst.payout_id = payout.id;
      remaining -= inst.amount;
      collected += inst.amount;
    }
    const all = tables.fundingInstallments.filter((i) => i.request_id === r.id);
    if (all.length && all.every((i) => i.status === 'paid' || i.status === 'waived')) r.status = 'repaid';
  });
  payout.installment_deduction = round2(collected);
  payout.net_amount = round2(Number(payout.gross_amount) - collected);
  return collected;
}

module.exports = {
  RETURN_RATE, MIN_AMOUNT, MAX_AMOUNT, MIN_MONTHS, MAX_MONTHS, OPEN_STATUSES,
  repaymentPlan, buildInstallments, markLate, collectDueInstallments, addMonths, round2,
};
