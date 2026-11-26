// Search, filter, sort and paging for the Shop and Category pages (UC-07, UC-08).
// The filters are the ones in the design: price range, maker type, in stock, AR preview available,
// in the virtual exhibition, has the maker's story. Sorting: newest, price low→high, price high→low.
const { MAKER_TYPE_PLURAL } = require('./format');

const PAGE_SIZE = 24;   // Final Design: "Showing 1–24 of 25 pieces"
const SORTS = Object.freeze({
  newest: { label: 'Newest', compare: (a, b) => new Date(b.created_at) - new Date(a.created_at) },
  price_asc: { label: 'Price: low to high', compare: (a, b) => a.buyer_price - b.buyer_price },
  price_desc: { label: 'Price: high to low', compare: (a, b) => b.buyer_price - a.buyer_price },
});
const OPTION_FILTERS = Object.freeze([
  { key: 'in_stock', label: 'In stock', test: (p) => p.stock_quantity > 0 },
  { key: 'ar', label: 'AR preview available', test: (p) => p.ar_available },
  { key: 'exhibition', label: 'In the virtual exhibition', test: (p) => p.in_exhibition },
  { key: 'story', label: "Has the maker's story", test: (p) => p.story_available },
]);
const MAKER_TYPES = Object.keys(MAKER_TYPE_PLURAL);

const toNumber = (v) => (v === undefined || v === null || String(v).trim() === '' || isNaN(Number(v)) ? null : Math.max(0, Number(v)));

function parseFilters(query) {
  const f = {
    q: String(query.q || '').trim().slice(0, 100),
    min: toNumber(query.min),
    max: toNumber(query.max),
    made_by: [].concat(query.made_by || []).filter((t) => MAKER_TYPES.includes(t)),
    sort: SORTS[query.sort] ? query.sort : 'newest',
    page: Math.max(1, parseInt(query.page, 10) || 1),
  };
  OPTION_FILTERS.forEach((o) => { f[o.key] = query[o.key] === '1'; });
  if (f.min !== null && f.max !== null && f.min > f.max) { const t = f.min; f.min = f.max; f.max = t; }
  return f;
}

// Search matches the piece (name, materials, description, category) or the maker (name, craft, city).
function matchesSearch(p, q) {
  if (!q) return true;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [p.name, p.materials, p.description, p.category_name, p.maker_name, p.maker_craft, p.maker_city].join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}

function applyCatalog(products, f, scope = {}) {
  let list = products.filter((p) =>
    (scope.categoryId ? p.category_id === scope.categoryId : true) &&
    matchesSearch(p, f.q) &&
    (f.min === null || p.buyer_price >= f.min) &&
    (f.max === null || p.buyer_price <= f.max) &&
    (!f.made_by.length || f.made_by.includes(p.maker_type)) &&
    OPTION_FILTERS.every((o) => !f[o.key] || o.test(p)));
  list = list.sort(SORTS[f.sort].compare);
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const items = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { items, total, page, pages, from: total ? (page - 1) * PAGE_SIZE + 1 : 0, to: Math.min(page * PAGE_SIZE, total) };
}

const activeFilterCount = (f) => (f.min !== null ? 1 : 0) + (f.max !== null ? 1 : 0) + f.made_by.length + OPTION_FILTERS.filter((o) => f[o.key]).length;

// Builds a query string from the current filters plus changes (used by sort links and paging).
function queryString(f, changes = {}) {
  const o = Object.assign({ q: f.q, min: f.min, max: f.max, made_by: f.made_by, sort: f.sort, page: f.page }, Object.fromEntries(OPTION_FILTERS.map((x) => [x.key, f[x.key] ? '1' : ''])), changes);
  if (o.sort === 'newest') delete o.sort;
  if (Number(o.page) === 1) delete o.page;
  const parts = [];
  Object.entries(o).forEach(([k, v]) => [].concat(v).forEach((x) => {
    if (x !== '' && x !== null && x !== undefined && x !== false) parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(x));
  }));
  return parts.length ? '?' + parts.join('&') : '';
}

module.exports = { PAGE_SIZE, SORTS, OPTION_FILTERS, MAKER_TYPES, parseFilters, applyCatalog, activeFilterCount, queryString };
