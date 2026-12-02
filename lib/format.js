// View helpers available in every EJS template (res.locals): money, dates, labels, icons and stars.
const MAKER_TYPE_LABEL = Object.freeze({
  artisan: 'Artisan',
  productive_family: 'Productive family',
  person_of_determination: 'Person of determination',
});
const MAKER_TYPE_PLURAL = Object.freeze({
  artisan: 'Artisans',
  productive_family: 'Productive families',
  person_of_determination: 'People of determination',
});
const ROLE_LABEL = Object.freeze({
  buyer: 'Buyer / Tourist',
  maker: 'Artisan / Productive family',
  funder: 'Funder / Supporter',
  admin: 'Administrator',
});
const SHIPPING_LABEL = Object.freeze({ standard: 'Standard', express: 'Express' });

const egp = (v) => 'EGP ' + Math.round(Number(v) || 0).toLocaleString('en-US');
const date = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d).toLocaleDateString('en-GB', opts).replace(/\bSept\b/, 'Sep') : '');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

const PATHS = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  cart: '<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  speak: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  a11y: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="7.5" r="1.4"/><path d="M7 10.5l5 1 5-1M12 11.5v3.5l-2.5 4M12 15l2.5 4"/>',
  ar: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  ig: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/>',
  fb: '<path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6l8.5 7 8.5-7"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  heartFull: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>',
  textSize: '<path d="M4 18L9 6l5 12M5.8 14h6.4M15 18l3-7 3 7M15.9 16h4.2"/>',
  cube360: '<ellipse cx="12" cy="12" rx="9" ry="4"/><path d="M12 3v18M3 12c0 5 4 9 9 9"/>',
};

function icon(name, size = 18, width = 1.7) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || ''}</svg>`;
}

function avatar(size = 48) {
  return `<span class="avatar" style="width:${size}px;height:${size}px" aria-hidden="true">${icon('user', Math.round(size * 0.45))}</span>`;
}

// Star rating that screen readers read as "4.6 out of 5 stars".
function stars(value, size = 15) {
  const v = Math.max(0, Math.min(5, Number(value) || 0));
  let out = '';
  for (let i = 1; i <= 5; i++) {
    const fill = Math.max(0, Math.min(1, v - (i - 1)));
    out += `<span class="star" style="width:${size}px;height:${size}px;font-size:${size}px;line-height:${size}px">★<span class="star-fill" style="width:${Math.round(fill * 100)}%">★</span></span>`;
  }
  return `<span class="stars" role="img" aria-label="${v.toFixed(1)} out of 5 stars">${out}</span>`;
}

// One label per database value, the same in every portal (System Design §8.2).
const STATUS_LABEL = Object.freeze({
  // order shown status (BR-14) and order status
  pending_payment: 'Awaiting payment', cod_confirmed: 'Confirmed · pay on delivery', paid: 'Paid', partly_shipped: 'Partly shipped', shipped: 'Shipped',
  partly_delivered: 'Partly delivered', delivered: 'Delivered', cancelled: 'Canceled', refunded: 'Refunded',
  // parcel (vendor order)
  new: 'New', preparing: 'Preparing', returned: 'Returned',
  // payment
  pending: 'Pending', succeeded: 'Succeeded', failed: 'Failed',
  // funding (System Design §8.2)
  draft: 'Draft', submitted: 'Submitted', under_review: 'Listed for funders', info_requested: 'More information requested',
  approved: 'Funded', rejected: 'Not funded', disbursed: 'Disbursed', repaying: 'Repaying', repaid: 'Repaid', defaulted: 'Defaulted',
  // installments
  scheduled: 'Scheduled', late: 'Late', waived: 'Waived',
  // products, lessons, users
  published: 'Published', archived: 'Archived', active: 'Active', suspended: 'Suspended', declined: 'Declined',
  // messages
  read: 'Read',
});
const STATUS_TONE = Object.freeze({
  delivered: 'ok', paid: 'ok', succeeded: 'ok', published: 'ok', active: 'ok', repaid: 'ok', read: 'gray',
  shipped: 'info', cod_confirmed: 'info', partly_shipped: 'info', partly_delivered: 'info', preparing: 'info', approved: 'info', disbursed: 'info', repaying: 'info', under_review: 'info',
  pending_payment: 'warn', new: 'warn', pending: 'warn', submitted: 'warn', info_requested: 'warn', late: 'warn', scheduled: 'gray',
  cancelled: 'bad', failed: 'bad', rejected: 'bad', declined: 'bad', suspended: 'bad', defaulted: 'bad', refunded: 'gray', returned: 'gray',
  draft: 'gray', archived: 'gray', waived: 'gray',
});
const statusLabel = (s) => STATUS_LABEL[s] || String(s || '').replace(/_/g, ' ');
const pill = (s, text) => `<span class="pill p-${STATUS_TONE[s] || 'gray'}">${text || statusLabel(s)}</span>`;
const PAYMENT_LABEL = Object.freeze({ card: 'Card', mobile_wallet: 'Mobile wallet', fawry: 'Fawry', cod: 'Cash on delivery' });
const TOPIC_LABEL = Object.freeze({ quality: 'Quality', pricing: 'Pricing', marketing: 'Marketing' });
const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const percent = (rate) => Math.round(Number(rate) * 100) + '%';
const money2 = (v) => 'EGP ' + (Math.round(Number(v) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

module.exports = {
  MAKER_TYPE_LABEL, MAKER_TYPE_PLURAL, ROLE_LABEL, SHIPPING_LABEL, PAYMENT_LABEL, TOPIC_LABEL, STATUS_LABEL,
  egp, money2, date, dateTime, percent, plural, icon, avatar, stars, statusLabel, pill,
};
