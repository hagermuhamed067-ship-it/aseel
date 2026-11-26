// MOCK DATA — table: promo_codes (D12). Either percent_off or amount_off is set.
// BR-11: the discount is paid from Aseel's service fee and never exceeds the fees in the order.
// BR-18: once per buyer; first-order codes only on the buyer's first order.
const days = (n) => new Date(Date.now() + n * 86400000).toISOString();
module.exports = [
  { id: 'pc-welcome', code: 'WELCOME10', description: "10% off your first order (paid from Aseel's service fee)", percent_off: 10, amount_off: null, min_order: 500, starts_at: days(-90), ends_at: days(180), max_uses: 500, used_count: 37, is_active: true, first_order_only: true, created_at: days(-90) },
  { id: 'pc-heritage', code: 'HERITAGE100', description: 'EGP 100 off orders from EGP 1,500', percent_off: null, amount_off: 100, min_order: 1500, starts_at: days(-30), ends_at: days(60), max_uses: 200, used_count: 12, is_active: true, first_order_only: false, created_at: days(-30) },
  { id: 'pc-ramadan', code: 'RAMADAN15', description: '15% off — Ramadan season', percent_off: 15, amount_off: null, min_order: 800, starts_at: days(-200), ends_at: days(-150), max_uses: 300, used_count: 214, is_active: true, first_order_only: false, created_at: days(-200) },
  { id: 'pc-test', code: 'STAFF50', description: 'Internal test code', percent_off: null, amount_off: 50, min_order: 0, starts_at: null, ends_at: null, max_uses: 10, used_count: 0, is_active: false, first_order_only: false, created_at: days(-10) },
];
