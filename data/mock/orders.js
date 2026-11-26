// MOCK DATA — tables: orders, vendor_orders, order_items, payments, maker_payouts (D6, D7, D9).
// Written as short "specs"; data/db.js turns them into rows and takes the price + fee snapshot (BR-03, BR-22)
// from the product and the maker's type, exactly as the checkout does. Times are relative to now (days / hours ago).
// Enums: OrderStatus pending_payment | paid | cancelled | refunded; VendorOrderStatus new | preparing | shipped | delivered | cancelled | returned;
//        PaymentMethod card | mobile_wallet | fawry; PaymentStatus pending | succeeded | failed | refunded.
module.exports = [
  {
    order_number: 'AS-10482', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 3 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-7F3A21C9D0', status: 'succeeded' },
    parcels: [
      { maker_id: 'u-om-mohamed', status: 'shipped', courier: 'Bosta', tracking: 'BO-58219347', shipped: { days: 1 }, items: [['qena-clay-water-jug', 1]] },
      { maker_id: 'u-nawal', status: 'shipped', courier: 'Bosta', tracking: 'BO-58219352', shipped: { days: 1 }, items: [['embroidered-diamond-cushion-cover', 1]] },
      { maker_id: 'u-salwa', status: 'preparing', items: [['heart-cutting-board', 2]] },
    ],
  },
  {
    order_number: 'AS-10477', buyer_id: 'u-laila', address_id: 'ad-laila', placed: { days: 3, hours: 3 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'mobile_wallet', provider: 'paymob', reference: 'PMB-1B88E04A52', wallet_phone: '01112345678', status: 'succeeded' },
    parcels: [{ maker_id: 'u-om-mohamed', status: 'new', items: [['terracotta-bud-vases-set-of-2', 1]] }],
  },
  {
    order_number: 'AS-10495', buyer_id: 'u-laila', address_id: 'ad-laila', placed: { hours: 5 }, shipping_method: 'express', status: 'pending_payment',
    payment: { method: 'fawry', provider: 'fawry', reference: '71820394517', status: 'pending' },
    parcels: [{ maker_id: 'u-om-mohamed', status: 'new', items: [['black-qena-vessel', 1]] }],
  },
  {
    // Fawry code issued more than 48 hours ago and never paid → "Code expired", the buyer can get a new code (UC-54).
    order_number: 'AS-10463', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 2, hours: 6 }, shipping_method: 'standard', status: 'pending_payment',
    payment: { method: 'fawry', provider: 'fawry', reference: '60415528730', status: 'pending' },
    parcels: [{ maker_id: 'u-dina', status: 'new', items: [['knot-cuff-bracelet', 1]] }],
  },
  {
    // A declined card leaves the order saved and awaiting payment (UC-16): the buyer can pay again or cancel.
    order_number: 'AS-10490', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { hours: 20 }, shipping_method: 'standard', status: 'pending_payment',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-D3C1129AF0', status: 'failed' },
    parcels: [{ maker_id: 'u-ibrahim', status: 'new', items: [['walnut-tray-with-brass-handles', 1]] }],
  },
  {
    // Delivered yesterday: inside the 48-hour window to report a damaged piece, and it can be rated (BR-12, BR-16).
    order_number: 'AS-10450', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 6 }, shipping_method: 'express', status: 'paid', promo: 'WELCOME10',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-88A0F1E2C4', status: 'succeeded' },
    parcels: [
      { maker_id: 'u-youssef', status: 'delivered', courier: 'Aramex', tracking: 'AR-4471551', shipped: { days: 4 }, delivered: { days: 1 }, items: [['olive-moon-vase', 1]] },
      { maker_id: 'u-dina', status: 'shipped', courier: 'Bosta', tracking: 'BO-58211904', shipped: { days: 2 }, items: [['stacking-ring-set', 1]] },
    ],
  },
  {
    order_number: 'AS-10311', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 20 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-55D0C3A817', status: 'succeeded' },
    parcels: [{ maker_id: 'u-mona', status: 'delivered', courier: 'Aramex', tracking: 'AR-4471029', shipped: { days: 18 }, delivered: { days: 15 }, payout_paid: { days: 10 }, items: [['desert-bottle-trio', 1]] }],
  },
  {
    order_number: 'AS-10175', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 38 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'fawry', provider: 'fawry', reference: '93817265041', status: 'succeeded' },
    parcels: [
      { maker_id: 'u-hassan', status: 'delivered', courier: 'Bosta', tracking: 'BO-57110288', shipped: { days: 36 }, delivered: { days: 33 }, payout_paid: { days: 31 }, items: [['nile-wave-vase-pair', 1]] },
      { maker_id: 'u-amr', status: 'delivered', courier: 'Bosta', tracking: 'BO-57110291', shipped: { days: 36 }, delivered: { days: 33 }, payout_paid: { days: 31 }, items: [['swirl-coffee-cups-pair', 1]] },
    ],
  },
  {
    order_number: 'AS-10402', buyer_id: 'u-laila', address_id: 'ad-laila', placed: { days: 12 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-44B9E0D2A1', status: 'succeeded' },
    parcels: [{ maker_id: 'u-om-mohamed', status: 'delivered', courier: 'Bosta', tracking: 'BO-58001120', shipped: { days: 10 }, delivered: { days: 8 }, items: [['sand-ripple-plate-set', 1], ['sand-dune-vase', 1]] }],
  },
  {
    order_number: 'AS-10420', buyer_id: 'u-laila', address_id: 'ad-laila', placed: { days: 9 }, shipping_method: 'standard', status: 'paid',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-91E2C7B3F8', status: 'succeeded' },
    parcels: [{ maker_id: 'u-om-mohamed', status: 'delivered', courier: 'Aramex', tracking: 'AR-4471302', shipped: { days: 7 }, delivered: { days: 2 }, items: [['qena-clay-water-jug', 1]] }],
  },
  {
    order_number: 'AS-10388', buyer_id: 'u-salma', address_id: 'ad-salma', placed: { days: 14 }, shipping_method: 'standard', status: 'cancelled', cancelled: { days: 13 }, cancel_reason: 'Canceled by the buyer before shipping.',
    payment: { method: 'card', provider: 'paymob', reference: 'PMB-2C7D90E1B5', status: 'refunded' },
    parcels: [{ maker_id: 'u-ragab', status: 'cancelled', items: [['gray-kerdasa-kilim', 1]] }],
  },
];
