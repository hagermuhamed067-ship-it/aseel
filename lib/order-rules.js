// Order, payment and promo-code rules (BR-04, BR-11, BR-14, BR-15, BR-16, BR-17, BR-18, BR-19).
const FAWRY_CODE_HOURS = 48;      // BR-17
const DAMAGE_REPORT_HOURS = 48;   // BR-16
const PAYOUT_DELAY_DAYS = 3;      // BR-19: parcels delivered at least 3 days before the Sunday payout
const REFUND_DAYS_TEXT = '5–7 working days';   // UC-55
const HOUR = 3600000;

// BR-14: the status buyers and admins see, worked out from the payment and the parcels.
// Cash on delivery: the order goes ahead before it is paid, so its status follows the parcels; it is paid on delivery.
function shownStatus(order, parcels, paymentMethod) {
  if (order.status === 'cancelled' || order.status === 'refunded') return order.status;
  const cod = paymentMethod === 'cod' && order.status === 'pending_payment';
  if (order.status === 'pending_payment' && !cod) return 'pending_payment';
  const live = (parcels || []).filter((p) => p.status !== 'cancelled');
  if (!live.length) return 'paid';
  const shipped = live.filter((p) => p.status === 'shipped' || p.status === 'delivered').length;
  const delivered = live.filter((p) => p.status === 'delivered').length;
  if (delivered === live.length) return 'delivered';
  if (delivered > 0) return 'partly_delivered';
  if (shipped === live.length) return 'shipped';
  if (shipped > 0) return 'partly_shipped';
  return cod ? 'cod_confirmed' : 'paid';
}

// BR-15: cancel only while every parcel is still new or preparing.
const canCancel = (order, parcels) => ['pending_payment', 'paid'].includes(order.status)
  && (parcels || []).length > 0 && parcels.every((p) => p.status === 'new' || p.status === 'preparing');

// BR-17: a pending Fawry code expires 48 hours after it was issued.
const fawryExpiresAt = (payment) => new Date(new Date(payment.created_at).getTime() + FAWRY_CODE_HOURS * HOUR);
const isFawryExpired = (payment, now = new Date()) => payment.method === 'fawry' && payment.status === 'pending' && fawryExpiresAt(payment) <= now;

// BR-16: a damaged piece can be reported within 48 hours of the parcel's delivery.
const damageDeadline = (parcel) => (parcel.delivered_at ? new Date(new Date(parcel.delivered_at).getTime() + DAMAGE_REPORT_HOURS * HOUR) : null);
const canReportDamage = (parcel, now = new Date()) => parcel.status === 'delivered' && !!parcel.delivered_at && damageDeadline(parcel) > now;

// BR-11: discount = min(code value, Aseel's service fees in the order); % codes are rounded to the pound.
function promoDiscount(code, itemsTotal, feesTotal) {
  const value = code.percent_off ? Math.round(itemsTotal * Number(code.percent_off) / 100) : Math.round(Number(code.amount_off || 0));
  return Math.max(0, Math.min(value, Math.round(feesTotal)));
}

// Checks a code for a buyer (UC-50, BR-18). Returns { ok, reason }.
function checkPromo(code, { itemsTotal, buyerUsedCodeIds, buyerHasOrders }, now = new Date()) {
  if (!code || !code.is_active) return { ok: false, reason: 'This code is not valid.' };
  if (code.starts_at && new Date(code.starts_at) > now) return { ok: false, reason: 'This code is not active yet.' };
  if (code.ends_at && new Date(code.ends_at) < now) return { ok: false, reason: 'This code has expired.' };
  if (code.max_uses !== null && code.max_uses !== undefined && code.used_count >= code.max_uses) return { ok: false, reason: 'This code has been fully used.' };
  if (itemsTotal < Number(code.min_order || 0)) return { ok: false, reason: 'This code needs an order of at least EGP ' + Math.round(code.min_order).toLocaleString('en-US') + '.' };
  if (buyerUsedCodeIds.includes(code.id)) return { ok: false, reason: 'You have already used this code.' };
  if (code.first_order_only && buyerHasOrders) return { ok: false, reason: 'This code is for your first order only.' };
  return { ok: true, reason: null };
}

// BR-19: the Sunday a payout is sent on, and whether a delivered parcel is old enough for it.
function nextSunday(from = new Date()) {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return d;
}
const payoutEligible = (deliveredAt, sunday) => !!deliveredAt && (sunday.getTime() - new Date(deliveredAt).getTime()) >= PAYOUT_DELAY_DAYS * 24 * HOUR;

module.exports = {
  FAWRY_CODE_HOURS, DAMAGE_REPORT_HOURS, PAYOUT_DELAY_DAYS, REFUND_DAYS_TEXT,
  shownStatus, canCancel, fawryExpiresAt, isFawryExpired, damageDeadline, canReportDamage,
  promoDiscount, checkPromo, nextSunday, payoutEligible,
};
