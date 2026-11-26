// Users, accessibility, password resets, catalogue, favorites, cart and contact messages.
// Every page reads data ONLY through the data modules (this file, orders.js, funding.js, lessons.js, admin.js),
// so moving to the real backend means re-implementing them with the same function names.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');
const site = require('./mock/site');
const { priceBreakdown } = require('../lib/pricing');

const now = () => new Date().toISOString();
const newId = db.newId;

const RESET_LINK_MINUTES = 60;   // BR-13: reset links expire after one hour
const MIN_PASSWORD_LENGTH = 8;

// ---------- users & access (UC-01, UC-02, UC-48) ----------
const normEmail = (s) => String(s || '').trim().toLowerCase();
const normPhone = (s) => String(s || '').replace(/[\s\-()]/g, '');
const isEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
const isPhone = (s) => /^\+?\d{8,15}$/.test(normPhone(s));

function findUserByContact(contact) {
  const c = String(contact || '').trim();
  if (!c) return null;
  return isEmail(c)
    ? db.users.find((u) => u.email && u.email === normEmail(c)) || null
    : db.users.find((u) => u.phone && u.phone === normPhone(c)) || null;
}
const findUserById = (id) => db.users.find((u) => u.id === id) || null;
const getMakerProfile = (userId) => db.makerProfiles.find((m) => m.user_id === userId) || null;

function publicUser(u) {
  if (!u) return null;
  const maker = u.role === 'maker' ? getMakerProfile(u.id) : null;
  return {
    id: u.id, role: u.role, full_name: u.full_name, email: u.email, phone: u.phone, status: u.status,
    maker_type: maker ? maker.maker_type : null,
  };
}

const checkPassword = (user, password) => !!user && bcrypt.compareSync(String(password || ''), user.password_hash);

// AD-1: buyers become active at once; makers and funders start as pending (BR-08).
function createUser({ role, full_name, contact, password, maker, onboarding_support }) {
  const email = isEmail(contact) ? normEmail(contact) : null;
  const phone = email ? null : normPhone(contact);
  const user = {
    id: newId('u'), role, full_name: full_name.trim(), email, phone,
    password_hash: bcrypt.hashSync(password, 10),
    status: role === 'buyer' ? 'active' : 'pending',
    is_verified: false, verified_at: null, verified_by: null, created_at: now(),
  };
  db.users.push(user);
  if (role === 'maker') db.makerProfiles.push({ user_id: user.id, maker_type: maker.maker_type, craft: maker.craft, city: maker.city.trim(), governorate: null, story: null });
  if (role === 'funder') db.funderProfiles.push({ user_id: user.id, organization: null });
  db.accessibilitySettings.push(Object.assign({ user_id: user.id }, db.defaultAccessibility, { onboarding_support: !!onboarding_support }));
  return user;
}

function getAccessibility(userId) {
  return db.accessibilitySettings.find((a) => a.user_id === userId) || Object.assign({ user_id: userId }, db.defaultAccessibility);
}
function saveAccessibility(userId, values) {
  let row = db.accessibilitySettings.find((a) => a.user_id === userId);
  if (!row) { row = Object.assign({ user_id: userId }, db.defaultAccessibility); db.accessibilitySettings.push(row); }
  Object.assign(row, values, { updated_at: now() });
  return row;
}

// UC-48 / BR-13: one-time link valid for one hour; only a hash of the token is stored.
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
function createPasswordReset(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.passwordResets.forEach((r) => { if (r.user_id === userId && !r.used_at) r.used_at = now(); });   // older links stop working
  db.passwordResets.push({
    id: newId('pr'), user_id: userId, token_hash: hashToken(token),
    expires_at: new Date(Date.now() + RESET_LINK_MINUTES * 60000).toISOString(), used_at: null, created_at: now(),
  });
  return token;
}
function findValidReset(token) {
  const r = db.passwordResets.find((x) => x.token_hash === hashToken(token));
  if (!r || r.used_at || new Date(r.expires_at) <= new Date()) return null;
  return r;
}
function resetPassword(token, newPassword) {
  const r = findValidReset(token);
  if (!r) return false;
  const u = findUserById(r.user_id);
  u.password_hash = bcrypt.hashSync(newPassword, 10);
  r.used_at = now();
  return true;
}

// ---------- catalogue (UC-06 .. UC-11) ----------
const categoryById = (id) => db.categories.find((c) => c.id === id) || null;
const getCategoryBySlug = (slug) => db.categories.find((c) => c.slug === slug) || null;

function ratingFor(productId) {
  const rs = db.reviews.filter((r) => r.product_id === productId);
  if (!rs.length) return { avg: 0, n: 0 };
  return { avg: Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10, n: rs.length };
}

// A product as the views need it: maker, category, first image and the price breakdown from lib/pricing.
function enrich(p) {
  const maker = findUserById(p.maker_id);
  const profile = getMakerProfile(p.maker_id);
  const cat = categoryById(p.category_id);
  const media = (p.media || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const firstImage = media.find((m) => m.media_type === 'image');
  return Object.assign({}, p, priceBreakdown(p.maker_price, profile.maker_type), {
    media,
    image: firstImage ? firstImage.url : null,
    image_alt: firstImage ? firstImage.alt_text || p.name : p.name,
    maker_name: maker.full_name,
    maker_type: profile.maker_type,
    maker_city: profile.city,
    maker_craft: profile.craft,
    maker_story: profile.story,
    category_name: cat.name,
    category_slug: cat.slug,
    ar_available: !!(p.ar_enabled && p.ar_model_url),               // BR-09
    story_available: !!(p.has_maker_story && profile.story),
    rating: ratingFor(p.id),
  });
}

// Only published products of active makers are shown to visitors and buyers.
function listPublishedProducts() {
  return db.products
    .filter((p) => p.status === 'published' && (findUserById(p.maker_id) || {}).status === 'active')
    .map(enrich);
}

function listCategories() {
  const published = listPublishedProducts();
  return db.categories.map((c) => Object.assign({}, c, { product_count: published.filter((p) => p.category_id === c.id).length }));
}

const getPublishedProduct = (id) => listPublishedProducts().find((p) => p.id === id) || null;
const moreFromMaker = (product, limit) => listPublishedProducts().filter((p) => p.maker_id === product.maker_id && p.id !== product.id).slice(0, limit);

function getReviews(productId) {
  return db.reviews
    .filter((r) => r.product_id === productId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((r) => Object.assign({}, r, { buyer_first_name: (findUserById(r.buyer_id) || { full_name: 'Buyer' }).full_name.split(' ')[0] }));
}

function makerRating(makerId) {
  const ids = new Set(db.products.filter((p) => p.maker_id === makerId).map((p) => p.id));
  const rs = db.reviews.filter((r) => ids.has(r.product_id));
  if (!rs.length) return { avg: 0, n: 0 };
  return { avg: Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10, n: rs.length };
}

function featuredProducts() {
  const all = listPublishedProducts();
  return site.featured.productIds.map((id) => all.find((p) => p.id === id)).filter(Boolean);
}

// Makers with a story, shown on Home ("The makers behind Aseel").
function makerStories(limit) {
  return db.makerProfiles
    .filter((m) => m.story && (findUserById(m.user_id) || {}).status === 'active')
    .map((m) => Object.assign({}, m, { full_name: findUserById(m.user_id).full_name, created_at: findUserById(m.user_id).created_at }))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(0, limit);
}

const listShippingRates = () => db.shippingRates.slice();
const shippingRate = (method) => db.shippingRates.find((s) => s.method === method) || null;
const listExhibitions = () => db.exhibitions.slice();
const exhibitionPieces = (exhibition) => listPublishedProducts().filter((p) => p.in_exhibition && p.category_id === exhibition.category_id);

// ---------- the maker's own products (UC-19 .. UC-24) ----------
const listMakerProducts = (makerId) => db.products.filter((p) => p.maker_id === makerId).map(enrich)
  .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
function getMakerProduct(makerId, productId) {
  const p = db.products.find((x) => x.id === productId && x.maker_id === makerId);
  return p ? enrich(p) : null;
}
const getAnyProduct = (productId) => { const p = db.products.find((x) => x.id === productId); return p ? enrich(p) : null; };

const slugify = (s) => s.toLowerCase().replace(/[×]/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'piece';
function uniqueProductId(name) {
  const base = slugify(name);
  let id = base;
  let n = 2;
  while (db.products.some((p) => p.id === id)) id = base + '-' + n++;
  return id;
}

// Saves a product. The fee rate is never taken from the form: it comes from the maker's type (BR-02).
function saveProduct(makerId, productId, values, newMedia) {
  let p = productId ? db.products.find((x) => x.id === productId && x.maker_id === makerId) : null;
  if (productId && !p) return null;
  if (!p) {
    p = { id: uniqueProductId(values.name), maker_id: makerId, media: [], created_at: now() };
    db.products.push(p);
  }
  Object.assign(p, values, { updated_at: now() });
  const start = p.media.length;
  (newMedia || []).forEach((m, i) => p.media.push(Object.assign({ alt_text: p.name, sort_order: start + i }, m)));
  return enrich(p);
}
function removeProductMedia(makerId, productId, url) {
  const p = db.products.find((x) => x.id === productId && x.maker_id === makerId);
  if (!p) return false;
  p.media = p.media.filter((m) => m.url !== url).map((m, i) => Object.assign(m, { sort_order: i }));
  return true;
}
function setProductStatus(productId, status, makerId) {
  const p = db.products.find((x) => x.id === productId && (!makerId || x.maker_id === makerId));
  if (!p || !['draft', 'published', 'archived'].includes(status)) return null;
  p.status = status;
  p.updated_at = now();
  return enrich(p);
}

// ---------- favorites & cart (UC-12, UC-13) ----------
const isFavorite = (userId, productId) => db.favorites.some((f) => f.user_id === userId && f.product_id === productId);
function toggleFavorite(userId, productId) {
  const i = db.favorites.findIndex((f) => f.user_id === userId && f.product_id === productId);
  if (i >= 0) { db.favorites.splice(i, 1); return false; }
  db.favorites.push({ user_id: userId, product_id: productId, created_at: now() });
  return true;
}
function listFavorites(userId) {
  return db.favorites.filter((f) => f.user_id === userId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((f) => { const p = db.products.find((x) => x.id === f.product_id); return p ? enrich(p) : null; })
    .filter((p) => p && p.status === 'published');
}

// Adds to the cart without going over the stock. Returns the quantity now in the cart.
function addToCart(userId, productId, quantity) {
  const p = getPublishedProduct(productId);
  if (!p || p.stock_quantity < 1) return 0;
  let row = db.cartItems.find((c) => c.user_id === userId && c.product_id === productId);
  if (!row) { row = { user_id: userId, product_id: productId, quantity: 0, added_at: now() }; db.cartItems.push(row); }
  row.quantity = Math.min(p.stock_quantity, row.quantity + Math.max(1, quantity));
  return row.quantity;
}
const cartCount = (userId) => db.cartItems.filter((c) => c.user_id === userId).reduce((s, c) => s + c.quantity, 0);

// ---------- contact messages (UC-49) ----------
function addContactMessage({ user_id, name, email, message }) {
  const row = { id: newId('cm'), user_id: user_id || null, name, email: normEmail(email), message, status: 'new', created_at: now() };
  db.contactMessages.push(row);
  return row;
}

module.exports = {
  site, RESET_LINK_MINUTES, MIN_PASSWORD_LENGTH,
  isEmail, isPhone, normEmail, normPhone,
  findUserByContact, findUserById, getMakerProfile, publicUser, checkPassword, createUser,
  getAccessibility, saveAccessibility,
  createPasswordReset, findValidReset, resetPassword,
  enrich, categoryById, listCategories, getCategoryBySlug, listPublishedProducts, getPublishedProduct, moreFromMaker,
  getReviews, ratingFor, makerRating, featuredProducts, makerStories,
  listShippingRates, shippingRate, listExhibitions, exhibitionPieces,
  listMakerProducts, getMakerProduct, getAnyProduct, saveProduct, removeProductMedia, setProductStatus,
  isFavorite, toggleFavorite, listFavorites, addToCart, cartCount,
  addContactMessage,
};
