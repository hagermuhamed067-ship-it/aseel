// Administrator: platform overview & revenue (UC-39), users (UC-40), promo codes (UC-52) and messages (UC-53).
const db = require('./db');
const store = require('./store');
const orders = require('./orders');
const funding = require('./funding');

const now = () => new Date().toISOString();
const monthStart = () => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; };

// Sales and service fees count paid orders only (canceled and unpaid orders are not revenue). Shipping is not revenue (BR-04).
function overview() {
  const paidOrders = db.orders.filter((o) => o.status === 'paid');
  const paidIds = new Set(paidOrders.map((o) => o.id));
  const paidParcels = db.vendorOrders.filter((v) => paidIds.has(v.order_id) && v.status !== 'cancelled');
  const start = monthStart();
  const thisMonth = paidOrders.filter((o) => new Date(o.placed_at) >= start);
  const thisMonthIds = new Set(thisMonth.map((o) => o.id));
  const discounts = paidOrders.reduce((s, o) => s + o.discount_amount, 0);

  const byCategory = db.categories.map((c) => {
    const items = db.orderItems.filter((i) => {
      const vo = paidParcels.find((v) => v.id === i.vendor_order_id);
      const p = db.products.find((x) => x.id === i.product_id);
      return vo && p && p.category_id === c.id;
    });
    return { name: c.name, sales: items.reduce((s, i) => s + i.line_buyer_total, 0), fees: items.reduce((s, i) => s + i.line_service_fee, 0), pieces: items.reduce((s, i) => s + i.quantity, 0) };
  });

  return {
    products_listed: db.products.filter((p) => p.status === 'published').length,
    products_draft: db.products.filter((p) => p.status === 'draft').length,
    total_sales: paidParcels.reduce((s, v) => s + v.buyer_total, 0),
    sales_this_month: db.vendorOrders.filter((v) => thisMonthIds.has(v.order_id) && v.status !== 'cancelled').reduce((s, v) => s + v.buyer_total, 0),
    fees_earned: paidParcels.reduce((s, v) => s + v.service_fee_total, 0) - discounts,   // BR-11: discounts are paid from the fee
    discounts,
    paid_orders: paidOrders.length,
    active_users: db.users.filter((u) => u.status === 'active').length,
    users_by_role: ['buyer', 'maker', 'funder', 'admin'].map((r) => ({ role: r, n: db.users.filter((u) => u.role === r && u.status === 'active').length })),
    by_category: byCategory,
    attention: {
      pending_users: db.users.filter((u) => u.status === 'pending').length,
      fawry_to_confirm: orders.pendingFawryPayments().filter((p) => !p.expired).length,
      parcels_to_deliver: db.vendorOrders.filter((v) => v.status === 'shipped').length,
      payouts_due: orders.listPayouts().filter((p) => p.eligible).length,
      funding_to_check: db.fundingRequests.filter((r) => r.status === 'submitted').length,
      late_installments: db.fundingInstallments.filter((i) => i.status === 'late').length,
      new_messages: db.contactMessages.filter((m) => m.status === 'new').length,
      draft_lessons: db.lessons.filter((l) => l.status === 'draft').length,
    },
    recent_orders: orders.listAllOrders().slice(0, 6),
  };
}

// ---------- users (UC-40) ----------
function listUsers({ role, status, q } = {}) {
  const query = String(q || '').trim().toLowerCase();
  return db.users
    .filter((u) => (!role || u.role === role) && (!status || u.status === status))
    .filter((u) => !query || [u.full_name, u.email, u.phone].join(' ').toLowerCase().includes(query))
    .sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0) || new Date(b.created_at) - new Date(a.created_at))
    .map((u) => {
      const maker = store.getMakerProfile(u.id);
      return Object.assign({}, store.publicUser(u), {
        created_at: u.created_at, is_verified: u.is_verified, maker,
        onboarding_support: store.getAccessibility(u.id).onboarding_support,
        record: u.role === 'maker' ? funding.trackRecord(u.id) : null,
      });
    });
}

// approve & verify / decline (pending accounts), suspend / reactivate (active / suspended accounts).
function changeUserStatus(adminId, userId, action) {
  const u = store.findUserById(userId);
  if (!u || u.id === adminId) return { error: 'You cannot change this account.' };
  if (action === 'approve' && u.status === 'pending') Object.assign(u, { status: 'active', is_verified: true, verified_at: now(), verified_by: adminId });
  else if (action === 'decline' && u.status === 'pending') u.status = 'declined';
  else if (action === 'suspend' && u.status === 'active' && u.role !== 'admin') u.status = 'suspended';
  else if (action === 'reactivate' && u.status === 'suspended') u.status = 'active';
  else return { error: 'This action is not possible for this account.' };
  return { user: u };
}

// ---------- products (UC-41) ----------
function listAllProducts({ status, q } = {}) {
  const query = String(q || '').trim().toLowerCase();
  return db.products.map(store.enrich)
    .filter((p) => (!status || p.status === status) && (!query || [p.name, p.maker_name, p.category_name].join(' ').toLowerCase().includes(query)))
    .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
}

// ---------- promo codes (UC-52) ----------
const listPromoCodes = () => db.promoCodes.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
function validatePromo(b, id) {
  const errors = {};
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) errors.code = 'Use 3–20 letters or digits.';
  else if (db.promoCodes.some((c) => c.code === code && c.id !== id)) errors.code = 'This code already exists.';
  const kind = b.kind;
  const value = Number(b.value);
  if (kind === 'percent' && !(value > 0 && value <= 100)) errors.value = 'A percentage between 1 and 100.';
  if (kind === 'amount' && !(value > 0)) errors.value = 'An amount above 0.';
  if (kind !== 'percent' && kind !== 'amount') errors.value = 'Choose percentage or fixed amount.';
  if (!(Number(b.min_order) >= 0) || String(b.min_order).trim() === '') errors.min_order = 'Enter a minimum order (0 for none).';
  if (b.max_uses && !(parseInt(b.max_uses, 10) > 0)) errors.max_uses = 'Leave empty for no limit, or a number above 0.';
  if (b.ends_at && isNaN(new Date(b.ends_at))) errors.ends_at = 'Enter a valid date.';
  return errors;
}
function savePromo(b) {
  const row = {
    id: db.newId('pc'), code: String(b.code).trim().toUpperCase(), description: String(b.description || '').trim() || null,
    percent_off: b.kind === 'percent' ? Number(b.value) : null, amount_off: b.kind === 'amount' ? Number(b.value) : null,
    min_order: Number(b.min_order), starts_at: now(), ends_at: b.ends_at ? new Date(b.ends_at + 'T23:59:59').toISOString() : null,
    max_uses: b.max_uses ? parseInt(b.max_uses, 10) : null, used_count: 0, is_active: true, first_order_only: b.first_order_only === '1', created_at: now(),
  };
  db.promoCodes.push(row);
  return row;
}
function togglePromo(id) {
  const c = db.promoCodes.find((x) => x.id === id);
  if (!c) return null;
  c.is_active = !c.is_active;
  return c;
}

// ---------- contact messages (UC-53) ----------
const listMessages = () => db.contactMessages.slice().sort((a, b) => (a.status === 'new' ? -1 : 0) - (b.status === 'new' ? -1 : 0) || new Date(b.created_at) - new Date(a.created_at));
function markMessageRead(id) {
  const m = db.contactMessages.find((x) => x.id === id);
  if (!m) return null;
  m.status = 'read';
  return m;
}

module.exports = { overview, listUsers, changeUserStatus, listAllProducts, listPromoCodes, validatePromo, savePromo, togglePromo, listMessages, markMessageRead };
