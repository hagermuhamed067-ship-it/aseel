// Account types a visitor can choose on Login / Create account (UC-01). Administrators are not self-registered.
// Order and wording follow the Final Design.
const ACCOUNT_TYPES = Object.freeze([
  { value: 'maker', label: 'Artisan / Productive family', hint: 'Sell your handmade work, get fair pricing and funding.' },
  { value: 'buyer', label: 'Buyer / Tourist', hint: 'Discover and buy authentic heritage pieces.' },
  { value: 'funder', label: 'Funder / Supporter', hint: 'Back makers with micro-funding.' },
]);
const DEFAULT_ACCOUNT_TYPE = 'maker';
const ACCOUNT_TYPE_VALUES = ACCOUNT_TYPES.map((t) => t.value);

// "I am" choices for makers — MakerType enum. The type decides the service-fee rate (BR-02).
const MAKER_TYPE_OPTIONS = Object.freeze([
  { value: 'artisan', label: 'An artisan' },
  { value: 'productive_family', label: 'A productive family' },
  { value: 'person_of_determination', label: 'A person of determination' },
]);

module.exports = { ACCOUNT_TYPES, DEFAULT_ACCOUNT_TYPE, ACCOUNT_TYPE_VALUES, MAKER_TYPE_OPTIONS };
