// Users, accessibility, password resets, catalogue, the maker's products, favorites, cart and contact messages — PostgreSQL.
// Every function is async. Fees and buyer prices come from the database's generated columns (NFR-03).
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const sql = require('../lib/sql');
const site = require('./mock/site');
const exhibitions = require('./mock/exhibitions');
const { uid } = require('../db/ids');

const RESET_CODE_MINUTES = 10;   // BR-13: a reset code works once, for 10 minutes
const RESET_MAX_ATTEMPTS = 5;    // five wrong codes lock it; the user asks for a new one
const RESET_RESEND_SECONDS = 60; // at most one new code a minute per account
const MIN_PASSWORD_LENGTH = 8;
const DEFAULT_ACCESSIBILITY = require('./mock/users').defaultAccessibility;

const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

// ---------- users & access (UC-01, UC-02, UC-48) ----------
const normEmail = (s) => String(s || '').trim().toLowerCase();
const normPhone = (s) => String(s || '').replace(/[\s\-()]/g, '');
const isEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
const isPhone = (s) => /^\+?\d{8,15}$/.test(normPhone(s));

const USER_SELECT = 'select u.*, mp.maker_type, mp.city as maker_city from users u left join maker_profiles mp on mp.user_id = u.id';

async function findUserByContact(contact) {
  const c = String(contact || '').trim();
  if (!c) return null;
  return isEmail(c) ? sql.one(USER_SELECT + ' where u.email = $1', [normEmail(c)]) : sql.one(USER_SELECT + ' where u.phone = $1', [normPhone(c)]);
}
const findUserById = async (id) => (isUuid(id) ? sql.one(USER_SELECT + ' where u.id = $1', [id]) : null);
const getMakerProfile = async (userId) => (isUuid(userId) ? sql.one('select * from maker_profiles where user_id = $1', [userId]) : null);

// The user as the pages see it (no password hash).
function publicUser(u) {
  if (!u) return null;
  return { id: u.id, role: u.role, full_name: u.full_name, email: u.email, phone: u.phone, status: u.status, maker_type: u.maker_type || null, maker_city: u.maker_city || null };
}

const checkPassword = (user, password) => !!user && !!user.password_hash && bcrypt.compareSync(String(password || ''), user.password_hash);

// AD-1: buyers become active at once; makers and funders start as pending (BR-08).
async function createUser({ role, full_name, contact, password, maker, onboarding_support }) {
  const email = isEmail(contact) ? normEmail(contact) : null;
  const phone = email ? null : normPhone(contact);
  return sql.tx(async (q) => {
    const [u] = await q('insert into users (role, full_name, email, phone, password_hash, status) values ($1, $2, $3, $4, $5, $6) returning *',
      [role, full_name.trim(), email, phone, bcrypt.hashSync(password, 10), role === 'buyer' ? 'active' : 'pending']);
    if (role === 'maker') await q('insert into maker_profiles (user_id, maker_type, craft, city) values ($1, $2, $3, $4)', [u.id, maker.maker_type, maker.craft, maker.city.trim()]);
    if (role === 'funder') await q('insert into funder_profiles (user_id) values ($1)', [u.id]);
    await q('insert into accessibility_settings (user_id, onboarding_support) values ($1, $2)', [u.id, !!onboarding_support]);
    return Object.assign(u, { maker_type: maker ? maker.maker_type : null });
  });
}

async function getAccessibility(userId) {
  const row = await sql.one('select * from accessibility_settings where user_id = $1', [userId]);
  return row || Object.assign({ user_id: userId }, DEFAULT_ACCESSIBILITY);
}
const A11Y_COLUMNS = ['text_size', 'high_contrast', 'read_aloud', 'reading_speed', 'voice_commands', 'keyboard_navigation', 'onboarding_support'];
async function saveAccessibility(userId, values) {
  const cols = A11Y_COLUMNS.filter((c) => values[c] !== undefined);
  const params = [userId].concat(cols.map((c) => values[c]));
  const insertCols = ['user_id'].concat(cols);
  const updates = cols.map((c) => c + ' = excluded.' + c).concat('updated_at = now()').join(', ');
  return sql.one('insert into accessibility_settings (' + insertCols.join(', ') + ') values (' + insertCols.map((_, i) => '$' + (i + 1)).join(', ') + ') ' +
    'on conflict (user_id) do update set ' + updates + ' returning *', params);
}

// UC-48 / BR-13: a 6-digit code sent by SMS or email. Only hashes are stored. The token stays in the session of the
// browser that asked, so a code only works there; five wrong tries lock it.
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const hashCode = (token, code) => hashToken(token + ':' + String(code).trim());
async function createResetCode(userId, channel) {
  return sql.tx(async (q) => {
    const [last] = await q("select extract(epoch from (now() - created_at)) as age from password_resets where user_id = $1 order by created_at desc limit 1", [userId]);
    if (last && Number(last.age) < RESET_RESEND_SECONDS) return { wait: Math.ceil(RESET_RESEND_SECONDS - Number(last.age)) };
    const token = crypto.randomBytes(32).toString('hex');
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await q('update password_resets set used_at = now() where user_id = $1 and used_at is null', [userId]);   // older codes stop working
    await q("insert into password_resets (user_id, token_hash, code_hash, channel, expires_at) values ($1, $2, $3, $4, now() + make_interval(mins => $5))",
      [userId, hashToken(token), hashCode(token, code), channel, RESET_CODE_MINUTES]);
    return { token, code };
  });
}
// Checks the code; with newPassword it also sets the password (one transaction). Returns { ok } or { error, left }.
async function useResetCode(token, code, newPassword) {
  return sql.tx(async (q) => {
    const [r] = await q('select * from password_resets where token_hash = $1 and used_at is null and expires_at > now() for update', [hashToken(token || '')]);
    if (!r || !r.code_hash) return { error: 'expired' };
    if (r.attempts >= RESET_MAX_ATTEMPTS) return { error: 'locked' };
    const a = Buffer.from(hashCode(token, code), 'hex');
    const b = Buffer.from(r.code_hash, 'hex');
    if (!/^\d{6}$/.test(String(code).trim()) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await q('update password_resets set attempts = attempts + 1 where id = $1', [r.id]);
      const left = RESET_MAX_ATTEMPTS - r.attempts - 1;
      return { error: left > 0 ? 'wrong' : 'locked', left };
    }
    if (newPassword) {
      await q('update users set password_hash = $1, updated_at = now() where id = $2', [bcrypt.hashSync(newPassword, 10), r.user_id]);
      await q('update password_resets set used_at = now() where id = $1', [r.id]);
    }
    return { ok: true };
  });
}

// ---------- catalogue (UC-06 .. UC-11) ----------
const categoryById = (id) => (Number.isInteger(Number(id)) && Number(id) > 0 ? sql.one('select * from categories where id = $1', [Number(id)]) : null);
const getCategoryBySlug = (slug) => sql.one('select * from categories where slug = $1', [String(slug || '')]);

const PRODUCT_SELECT = `
  select p.*, c.name as category_name, c.slug as category_slug,
         u.full_name as maker_name, u.status as maker_status, mp.maker_type, mp.city as maker_city, mp.craft as maker_craft, mp.story as maker_story,
         (select coalesce(json_agg(json_build_object('url', m.url, 'media_type', m.media_type, 'alt_text', m.alt_text, 'sort_order', m.sort_order) order by m.sort_order), '[]'::json)
            from product_media m where m.product_id = p.id) as media,
         (select round(avg(r.rating), 1) from product_reviews r where r.product_id = p.id) as rating_avg,
         (select count(*) from product_reviews r where r.product_id = p.id) as rating_n
  from products p
  join categories c on c.id = p.category_id
  join users u on u.id = p.maker_id
  join maker_profiles mp on mp.user_id = p.maker_id`;
const PUBLISHED = " p.status = 'published' and u.status = 'active' ";

// A product as the views need it: the first image, the AR / story flags (BR-09) and the rating.
function finish(p) {
  if (!p) return null;
  const media = (p.media || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const firstImage = media.find((m) => m.media_type === 'image');
  return Object.assign(p, {
    media,
    image: firstImage ? firstImage.url : null,
    image_alt: firstImage ? firstImage.alt_text || p.name : p.name,
    service_fee_percent: Math.round(p.service_fee_rate * 100),
    ar_available: !!(p.ar_enabled && p.ar_model_url),
    story_available: !!(p.has_maker_story && p.maker_story),
    rating: { avg: p.rating_avg ? Number(p.rating_avg) : 0, n: Number(p.rating_n) || 0 },
  });
}

const listPublishedProducts = async () => (await sql.query(PRODUCT_SELECT + ' where' + PUBLISHED + 'order by p.created_at desc')).map(finish);
const getPublishedProduct = async (id) => (isUuid(id) ? finish(await sql.one(PRODUCT_SELECT + ' where p.id = $1 and' + PUBLISHED, [id])) : null);
const getAnyProduct = async (id) => (isUuid(id) ? finish(await sql.one(PRODUCT_SELECT + ' where p.id = $1', [id])) : null);
const moreFromMaker = async (product, limit) => (await sql.query(PRODUCT_SELECT + ' where p.maker_id = $1 and p.id <> $2 and' + PUBLISHED + 'order by p.created_at desc limit $3', [product.maker_id, product.id, limit])).map(finish);

async function listCategories() {
  return sql.query(`select c.*, (select count(*) from products p join users u on u.id = p.maker_id where p.category_id = c.id and${PUBLISHED}) as product_count
                    from categories c order by c.sort_order`);
}

async function getReviews(productId) {
  return sql.query(`select r.*, split_part(u.full_name, ' ', 1) as buyer_first_name from product_reviews r join users u on u.id = r.buyer_id
                    where r.product_id = $1 order by r.created_at desc`, [productId]);
}
async function ratingFor(productId) {
  const r = await sql.one('select round(avg(rating), 1) as avg, count(*) as n from product_reviews where product_id = $1', [productId]);
  return { avg: r.avg ? Number(r.avg) : 0, n: Number(r.n) };
}
async function makerRating(makerId) {
  const r = await sql.one('select round(avg(r.rating), 1) as avg, count(*) as n from product_reviews r join products p on p.id = r.product_id where p.maker_id = $1', [makerId]);
  return { avg: r.avg ? Number(r.avg) : 0, n: Number(r.n) };
}

async function featuredProducts() {
  const ids = site.featured.productIds.map(uid);
  const rows = (await sql.query(PRODUCT_SELECT + ' where p.id = any($1::uuid[]) and' + PUBLISHED, [ids])).map(finish);
  return ids.map((id) => rows.find((p) => p.id === id)).filter(Boolean);
}

// Makers with a story, shown on Home ("The makers behind Aseel").
const makerStories = (limit) => sql.query(`select mp.*, u.full_name, u.created_at from maker_profiles mp join users u on u.id = mp.user_id
                                           where mp.story is not null and u.status = 'active' order by u.created_at limit $1`, [limit]);

const listShippingRates = () => sql.query('select * from shipping_rates order by price');
const shippingRate = (method) => (['standard', 'express'].includes(method) ? sql.one('select * from shipping_rates where method = $1', [method]) : null);
// Exhibitions are site content (not a database table in the ERD).
const listExhibitions = async () => exhibitions.slice();
const exhibitionPieces = async (exhibition) => (await sql.query(PRODUCT_SELECT + ' where p.in_exhibition and p.category_id = $1 and' + PUBLISHED + 'order by p.created_at desc', [exhibition.category_id])).map(finish);

// ---------- the maker's own products (UC-19 .. UC-24) ----------
const listMakerProducts = async (makerId) => (await sql.query(PRODUCT_SELECT + ' where p.maker_id = $1 order by p.updated_at desc', [makerId])).map(finish);
const getMakerProduct = async (makerId, productId) => (isUuid(productId) ? finish(await sql.one(PRODUCT_SELECT + ' where p.id = $1 and p.maker_id = $2', [productId, makerId])) : null);

const PRODUCT_COLUMNS = ['name', 'category_id', 'stock_quantity', 'description', 'materials', 'dimensions', 'weight_kg', 'maker_price', 'status',
  'pricing_materials', 'pricing_hours', 'pricing_hour_rate', 'pricing_packaging', 'pricing_margin', 'ar_enabled', 'ar_model_url', 'in_exhibition', 'has_maker_story'];

// Saves a product. The fee rate is set by the database from the maker's type (BR-02), never from the form.
async function saveProduct(makerId, productId, values, newMedia) {
  if (productId && !isUuid(productId)) return null;
  const id = await sql.tx(async (q) => {
    let pid = productId;
    const vals = PRODUCT_COLUMNS.map((c) => (values[c] === undefined ? null : values[c]));
    if (pid) {
      const set = PRODUCT_COLUMNS.map((c, i) => c + ' = $' + (i + 3)).join(', ');
      const r = await q('update products set ' + set + ' where id = $1 and maker_id = $2 returning id', [pid, makerId].concat(vals));
      if (!r.length) return null;
    } else {
      const r = await q('insert into products (maker_id, ' + PRODUCT_COLUMNS.join(', ') + ') values ($1, ' + PRODUCT_COLUMNS.map((_, i) => '$' + (i + 2)).join(', ') + ') returning id', [makerId].concat(vals));
      pid = r[0].id;
    }
    const [{ n }] = await q('select count(*) as n from product_media where product_id = $1', [pid]);
    for (let i = 0; i < (newMedia || []).length; i++) {
      await q('insert into product_media (product_id, url, media_type, alt_text, sort_order) values ($1, $2, $3, $4, $5)', [pid, newMedia[i].url, newMedia[i].media_type, values.name, Number(n) + i]);
    }
    return pid;
  });
  return id ? getMakerProduct(makerId, id) : null;
}

async function removeProductMedia(makerId, productId, url) {
  if (!isUuid(productId)) return false;
  return sql.tx(async (q) => {
    const own = await q('select 1 from products where id = $1 and maker_id = $2', [productId, makerId]);
    if (!own.length) return false;
    await q('delete from product_media where product_id = $1 and url = $2', [productId, url]);
    const rest = await q('select id from product_media where product_id = $1 order by sort_order', [productId]);
    for (let i = 0; i < rest.length; i++) await q('update product_media set sort_order = $1 where id = $2', [i, rest[i].id]);
    return true;
  });
}

async function setProductStatus(productId, status, makerId) {
  if (!isUuid(productId) || !['draft', 'published', 'archived'].includes(status)) return null;
  const r = makerId
    ? await sql.one('update products set status = $1 where id = $2 and maker_id = $3 returning id', [status, productId, makerId])
    : await sql.one('update products set status = $1 where id = $2 returning id', [status, productId]);
  return r ? getAnyProduct(r.id) : null;
}

// ---------- favorites & cart (UC-12, UC-13) ----------
const isFavorite = async (userId, productId) => !!(await sql.one('select 1 as x from favorites where user_id = $1 and product_id = $2', [userId, productId]));
async function toggleFavorite(userId, productId) {
  const del = await sql.query('delete from favorites where user_id = $1 and product_id = $2 returning product_id', [userId, productId]);
  if (del.length) return false;
  await sql.query('insert into favorites (user_id, product_id) values ($1, $2) on conflict do nothing', [userId, productId]);
  return true;
}
const listFavorites = async (userId) => (await sql.query(PRODUCT_SELECT + " join favorites f on f.product_id = p.id where f.user_id = $1 and p.status = 'published' order by f.created_at desc", [userId])).map(finish);

// Adds to the cart without going over the stock. Returns the quantity now in the cart.
async function addToCart(userId, productId, quantity) {
  const p = await getPublishedProduct(productId);
  if (!p || p.stock_quantity < 1) return 0;
  const r = await sql.one(`insert into cart_items (user_id, product_id, quantity) values ($1, $2, least($3::int, $4::int))
                           on conflict (user_id, product_id) do update set quantity = least(cart_items.quantity + $3::int, $4::int) returning quantity`,
  [userId, productId, Math.max(1, quantity), p.stock_quantity]);
  return r.quantity;
}
const cartCount = async (userId) => Number((await sql.one('select coalesce(sum(quantity), 0) as n from cart_items where user_id = $1', [userId])).n);

// ---------- contact messages (UC-49) ----------
// UC-49: every Contact Us message and damage report is saved, then emailed to the Aseel team (site.contact.email).
// The email is sent in the background: a mail problem never stops the visitor's message from being saved.
async function addContactMessage({ user_id, name, email, message }) {
  const row = await sql.one('insert into contact_messages (user_id, name, email, message) values ($1, $2, $3, $4) returning *', [user_id || null, name, normEmail(email), message]);
  require('../lib/notify').notifyTeam({ to: site.contact.email, name, email: row.email, message }).catch(() => {});
  return row;
}

module.exports = {
  site, RESET_CODE_MINUTES, RESET_MAX_ATTEMPTS, RESET_RESEND_SECONDS, MIN_PASSWORD_LENGTH, isUuid,
  isEmail, isPhone, normEmail, normPhone,
  findUserByContact, findUserById, getMakerProfile, publicUser, checkPassword, createUser,
  getAccessibility, saveAccessibility,
  createResetCode, useResetCode,
  finish, PRODUCT_SELECT, categoryById, listCategories, getCategoryBySlug, listPublishedProducts, getPublishedProduct, getAnyProduct, moreFromMaker,
  getReviews, ratingFor, makerRating, featuredProducts, makerStories,
  listShippingRates, shippingRate, listExhibitions, exhibitionPieces,
  listMakerProducts, getMakerProduct, saveProduct, removeProductMedia, setProductStatus,
  isFavorite, toggleFavorite, listFavorites, addToCart, cartCount,
  addContactMessage,
};
