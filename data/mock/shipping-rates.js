// MOCK DATA — table: shipping_rates (D8, reference data). Enum ShippingMethod: standard | express.
// Replace with: SELECT * FROM shipping_rates ORDER BY price
module.exports = [
  { method: 'standard', price: 85, eta_text: '3–5 working days' },
  { method: 'express', price: 150, eta_text: '1–2 working days' },
];
