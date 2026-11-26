// Loads the demo dataset (db/mock-dataset.js) into an empty database created from db/schema.sql.
// Generated columns (fees, buyer prices, totals) are left to the database. Run `npm run db:reset` to start again.
const { buildDataset } = require('./mock-dataset');
const { uid } = require('./ids');

// Columns written for each table, in foreign-key order. Every *_id / id value is mapped to a stable uuid.
const TABLES = [
  ['users', 'users', ['id', 'role', 'full_name', 'email', 'phone', 'password_hash', 'status', 'is_verified', 'created_at']],
  ['makerProfiles', 'maker_profiles', ['user_id', 'maker_type', 'craft', 'city', 'governorate', 'story']],
  ['funderProfiles', 'funder_profiles', ['user_id', 'organization']],
  ['accessibilitySettings', 'accessibility_settings', ['user_id', 'text_size', 'high_contrast', 'read_aloud', 'reading_speed', 'voice_commands', 'keyboard_navigation', 'onboarding_support']],
  ['addresses', 'addresses', ['id', 'user_id', 'full_name', 'phone', 'street', 'city', 'governorate', 'is_default']],
  ['contactMessages', 'contact_messages', ['id', 'user_id', 'name', 'email', 'message', 'status', 'created_at']],
  ['categories', 'categories', ['id', 'name', 'slug', 'description', 'image_url', 'sort_order']],
  ['products', 'products', ['id', 'maker_id', 'category_id', 'name', 'description', 'materials', 'dimensions', 'weight_kg', 'stock_quantity', 'status', 'maker_price', 'ar_enabled', 'ar_model_url', 'in_exhibition', 'has_maker_story', 'created_at']],
  ['productMedia', 'product_media', ['id', 'product_id', 'url', 'media_type', 'alt_text', 'sort_order']],
  ['favorites', 'favorites', ['user_id', 'product_id', 'created_at']],
  ['cartItems', 'cart_items', ['user_id', 'product_id', 'quantity', 'added_at']],
  ['shippingRates', 'shipping_rates', ['method', 'price', 'eta_text']],
  ['promoCodes', 'promo_codes', ['id', 'code', 'description', 'percent_off', 'amount_off', 'min_order', 'starts_at', 'ends_at', 'max_uses', 'used_count', 'is_active', 'first_order_only', 'created_at']],
  ['orders', 'orders', ['id', 'order_number', 'buyer_id', 'shipping_address', 'shipping_method', 'items_total', 'shipping_fee', 'promo_code_id', 'discount_amount', 'status', 'placed_at', 'cancelled_at', 'cancel_reason']],
  ['vendorOrders', 'vendor_orders', ['id', 'order_id', 'maker_id', 'status', 'courier', 'tracking_number', 'shipped_at', 'delivered_at']],
  ['orderItems', 'order_items', ['id', 'vendor_order_id', 'product_id', 'product_name', 'quantity', 'unit_maker_price', 'service_fee_rate']],
  ['payments', 'payments', ['id', 'order_id', 'method', 'provider', 'provider_reference', 'wallet_phone', 'amount', 'status', 'paid_at', 'created_at']],
  ['makerPayouts', 'maker_payouts', ['id', 'maker_id', 'vendor_order_id', 'gross_amount', 'installment_deduction', 'paid_at']],
  ['reviews', 'product_reviews', ['id', 'order_item_id', 'product_id', 'buyer_id', 'rating', 'comment', 'created_at']],
  ['fundingRequests', 'funding_requests', ['id', 'request_number', 'maker_id', 'funder_id', 'purpose', 'description', 'voice_note_url', 'amount', 'repayment_months', 'return_rate', 'cost_breakdown', 'monthly_sales_now', 'monthly_sales_expected', 'expected_margin', 'status', 'decision_note', 'maker_reply', 'submitted_at', 'decided_at', 'disbursed_at', 'created_at']],
  ['fundingDocuments', 'funding_documents', ['id', 'request_id', 'file_url', 'file_name', 'uploaded_at']],
  ['fundingInstallments', 'funding_installments', ['id', 'request_id', 'installment_no', 'due_date', 'amount', 'status', 'paid_at', 'payout_id']],
  ['lessons', 'incubator_lessons', ['id', 'title', 'summary', 'topic', 'lesson_type', 'content', 'video_url', 'duration_minutes', 'cover_image_url', 'is_featured', 'status', 'author_id', 'published_at', 'created_at']],
  ['lessonProgress', 'lesson_progress', ['user_id', 'lesson_id', 'progress_pct', 'completed_at', 'updated_at']],
];
const ID_COLUMNS = new Set(['id', 'user_id', 'maker_id', 'buyer_id', 'funder_id', 'product_id', 'order_id', 'vendor_order_id', 'request_id', 'payout_id', 'lesson_id', 'author_id', 'promo_code_id', 'order_item_id', 'verified_by']);

function value(table, col, v) {
  if (v === undefined || v === null) return null;
  if (ID_COLUMNS.has(col) && !(table === 'categories' && col === 'id')) return uid(String(v));
  if (col === 'shipping_address') return JSON.stringify(v);
  return v;
}

async function seed({ tx }) {
  const d = buildDataset();
  await tx(async (q) => {
    for (const [key, table, cols] of TABLES) {
      const rows = d[key] || [];
      const BATCH = 50;
      for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH);
        const params = [];
        const tuples = chunk.map((row) => '(' + cols.map((c) => { params.push(value(table, c, row[c])); return '$' + params.length; }).join(', ') + ')');
        await q('insert into ' + table + ' (' + cols.join(', ') + ') values ' + tuples.join(', '), params);
      }
    }
    // categories use a serial id: move the sequence past the seeded ids.
    await q("select setval(pg_get_serial_sequence('categories', 'id'), (select max(id) from categories))");
  });
}

module.exports = { seed };
