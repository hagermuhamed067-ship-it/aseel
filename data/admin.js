// Administrator — PostgreSQL: platform overview & revenue (UC-39), users (UC-40), products (UC-41),
// promo codes (UC-52) and Contact Us messages (UC-53).
const sql = require('../lib/sql');
const store = require('./store');
const orders = require('./orders');
const funding = require('./funding');

const { isUuid } = store;

// Sales and service fees count paid orders only; shipping is not revenue (BR-04); discounts are paid from the fee (BR-11).
async function overview() {
  const t = await sql.one(`select
      (select count(*) from products where status = 'published') as products_listed,
      (select count(*) from products where status = 'draft') as products_draft,
      (select coalesce(sum(v.buyer_total), 0) from vendor_orders v join orders o on o.id = v.order_id where o.status = 'paid' and v.status <> 'cancelled') as total_sales,
      (select coalesce(sum(v.buyer_total), 0) from vendor_orders v join orders o on o.id = v.order_id where o.status = 'paid' and v.status <> 'cancelled' and o.placed_at >= date_trunc('month', now())) as sales_this_month,
      (select coalesce(sum(v.service_fee_total), 0) from vendor_orders v join orders o on o.id = v.order_id where o.status = 'paid' and v.status <> 'cancelled') as fees_gross,
      (select coalesce(sum(discount_amount), 0) from orders where status = 'paid') as discounts,
      (select count(*) from orders where status = 'paid') as paid_orders,
      (select count(*) from users where status = 'active') as active_users,
      (select count(*) from users where status = 'pending') as pending_users,
      (select count(*) from vendor_orders where status = 'shipped') as parcels_to_deliver,
      (select count(*) from funding_requests where status = 'submitted') as funding_to_check,
      (select count(*) from funding_installments where status = 'late') as late_installments,
      (select count(*) from contact_messages where status = 'new') as new_messages,
      (select count(*) from incubator_lessons where status = 'draft') as draft_lessons`);
  const usersByRole = await sql.query(`select r.role, (select count(*) from users u where u.role = r.role and u.status = 'active') as n
                                       from unnest(array['buyer', 'maker', 'funder', 'admin']::user_role[]) as r(role)`);
  const byCategory = await sql.query(`select c.name, coalesce(sum(oi.line_buyer_total), 0) as sales, coalesce(sum(oi.line_service_fee), 0) as fees, coalesce(sum(oi.quantity), 0) as pieces
      from categories c
      left join products p on p.category_id = c.id
      left join order_items oi on oi.product_id = p.id
        and exists (select 1 from vendor_orders v join orders o on o.id = v.order_id where v.id = oi.vendor_order_id and o.status = 'paid' and v.status <> 'cancelled')
      group by c.id, c.name, c.sort_order order by c.sort_order`);
  const fawry = await orders.pendingFawryPayments();
  const payouts = await orders.listPayouts();
  const recent = await sql.query('select * from orders order by placed_at desc limit 6');
  const recentOrders = [];
  for (const o of recent) recentOrders.push(await orders.orderView(o));
  return {
    products_listed: t.products_listed, products_draft: t.products_draft, total_sales: t.total_sales, sales_this_month: t.sales_this_month,
    fees_earned: t.fees_gross - t.discounts, discounts: t.discounts, paid_orders: t.paid_orders, active_users: t.active_users,
    users_by_role: usersByRole, by_category: byCategory,
    attention: {
      pending_users: t.pending_users, fawry_to_confirm: fawry.filter((p) => !p.expired).length, parcels_to_deliver: t.parcels_to_deliver,
      payouts_due: payouts.filter((p) => p.eligible).length, funding_to_check: t.funding_to_check, late_installments: t.late_installments,
      new_messages: t.new_messages, draft_lessons: t.draft_lessons,
    },
    recent_orders: recentOrders,
  };
}

// ---------- users (UC-40) ----------
async function listUsers({ role, status, q } = {}) {
  const rows = await sql.query(`select u.*, mp.maker_type, row_to_json(mp) as maker, a.onboarding_support
      from users u left join maker_profiles mp on mp.user_id = u.id left join accessibility_settings a on a.user_id = u.id
      where ($1::user_role is null or u.role = $1) and ($2::account_status is null or u.status = $2)
        and ($3::text is null or (u.full_name || ' ' || coalesce(u.email::text, '') || ' ' || coalesce(u.phone, '')) ilike '%' || $3 || '%')
      order by (u.status = 'pending') desc, u.created_at desc`, [role || null, status || null, String(q || '').trim() || null]);
  const out = [];
  for (const u of rows) {
    out.push(Object.assign(store.publicUser(u), {
      created_at: u.created_at, is_verified: u.is_verified, maker: u.maker, onboarding_support: !!u.onboarding_support,
      record: u.role === 'maker' ? await funding.trackRecord(u.id) : null,
    }));
  }
  return out;
}

// approve & verify / decline (pending accounts), suspend / reactivate (active / suspended accounts).
async function changeUserStatus(adminId, userId, action) {
  if (!isUuid(userId) || userId === adminId) return { error: 'You cannot change this account.' };
  const SQL = {
    approve: "update users set status = 'active', is_verified = true, verified_at = now(), verified_by = $2, updated_at = now() where id = $1 and status = 'pending' returning *",
    decline: "update users set status = 'declined', updated_at = now() where id = $1 and status = 'pending' and $2::uuid is not null returning *",
    suspend: "update users set status = 'suspended', updated_at = now() where id = $1 and status = 'active' and role <> 'admin' and $2::uuid is not null returning *",
    reactivate: "update users set status = 'active', updated_at = now() where id = $1 and status = 'suspended' and $2::uuid is not null returning *",
  }[action];
  const u = SQL ? await sql.one(SQL, [userId, adminId]) : null;
  return u ? { user: u } : { error: 'This action is not possible for this account.' };
}

// ---------- products (UC-41) ----------
async function listAllProducts({ status, q } = {}) {
  const rows = await sql.query(store.PRODUCT_SELECT + ` where ($1::product_status is null or p.status = $1)
      and ($2::text is null or (p.name || ' ' || u.full_name || ' ' || c.name) ilike '%' || $2 || '%') order by p.updated_at desc`, [status || null, String(q || '').trim() || null]);
  return rows.map(store.finish);
}

// ---------- promo codes (UC-52) ----------
const listPromoCodes = () => sql.query('select * from promo_codes order by created_at desc');
async function validatePromo(b) {
  const errors = {};
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) errors.code = 'Use 3–20 letters or digits.';
  else if (await sql.one('select 1 as x from promo_codes where code = $1', [code])) errors.code = 'This code already exists.';
  const value = Number(b.value);
  if (b.kind === 'percent' && !(value > 0 && value <= 100)) errors.value = 'A percentage between 1 and 100.';
  if (b.kind === 'amount' && !(value > 0)) errors.value = 'An amount above 0.';
  if (b.kind !== 'percent' && b.kind !== 'amount') errors.value = 'Choose percentage or fixed amount.';
  if (!(Number(b.min_order) >= 0) || String(b.min_order).trim() === '') errors.min_order = 'Enter a minimum order (0 for none).';
  if (b.max_uses && !(parseInt(b.max_uses, 10) > 0)) errors.max_uses = 'Leave empty for no limit, or a number above 0.';
  if (b.ends_at && isNaN(new Date(b.ends_at))) errors.ends_at = 'Enter a valid date.';
  return errors;
}
const savePromo = (b) => sql.one(`insert into promo_codes (code, description, percent_off, amount_off, min_order, starts_at, ends_at, max_uses, first_order_only)
                                  values ($1, $2, $3, $4, $5, now(), $6, $7, $8) returning *`, [
  String(b.code).trim().toUpperCase(), String(b.description || '').trim() || null,
  b.kind === 'percent' ? Number(b.value) : null, b.kind === 'amount' ? Number(b.value) : null, Number(b.min_order),
  b.ends_at ? new Date(b.ends_at + 'T23:59:59').toISOString() : null, b.max_uses ? parseInt(b.max_uses, 10) : null, b.first_order_only === '1',
]);
const togglePromo = (id) => (isUuid(id) ? sql.one('update promo_codes set is_active = not is_active where id = $1 returning *', [id]) : null);

// ---------- contact messages (UC-53) ----------
const listMessages = () => sql.query("select * from contact_messages order by (status = 'new') desc, created_at desc");
const markMessageRead = (id) => (isUuid(id) ? sql.one("update contact_messages set status = 'read' where id = $1 returning *", [id]) : null);

module.exports = { overview, listUsers, changeUserStatus, listAllProducts, listPromoCodes, validatePromo, savePromo, togglePromo, listMessages, markMessageRead };
