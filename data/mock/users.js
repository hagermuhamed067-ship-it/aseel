// MOCK DATA — tables: users, maker_profiles, funder_profiles, accessibility_settings (D1, D2).
// Test accounts only. Every demo account uses the test password in DEMO_PASSWORD; the store hashes it
// with bcrypt at start-up, so no plain password is ever kept on a user record (NFR-02).
// Enums used: UserRole (buyer | maker | funder | admin), AccountStatus (pending | active | suspended | declined),
// MakerType (artisan | productive_family | person_of_determination), TextSize (small | default | large | extra_large).
const DEMO_PASSWORD = 'Aseel@2026';

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

const users = [
  { id: 'u-admin', role: 'admin', full_name: 'Aya Mostafa', email: 'admin@aseel.test', phone: '01000000001', status: 'active', is_verified: true, created_at: daysAgo(285) },
  { id: 'u-salma', role: 'buyer', full_name: 'Salma Adel', email: 'salma@aseel.test', phone: '01023456789', status: 'active', is_verified: true, created_at: daysAgo(197) },
  { id: 'u-laila', role: 'buyer', full_name: 'Laila Samir', email: 'laila@aseel.test', phone: '01112345678', status: 'active', is_verified: true, created_at: daysAgo(322) },
  { id: 'u-omar', role: 'buyer', full_name: 'Omar Nabil', email: 'omar@aseel.test', phone: '01234567890', status: 'suspended', is_verified: true, created_at: daysAgo(210) },
  { id: 'u-karim', role: 'funder', full_name: 'Karim Fawzy', email: 'karim@aseel.test', phone: '01098765432', status: 'active', is_verified: true, created_at: daysAgo(453) },
  { id: 'u-rania', role: 'funder', full_name: 'Rania Helmy', email: 'rania@aseel.test', phone: '01187654321', status: 'pending', is_verified: false, created_at: daysAgo(4) },
  { id: 'u-tarek', role: 'funder', full_name: 'Tarek Zaki', email: 'tarek@aseel.test', phone: '01276543210', status: 'declined', is_verified: false, created_at: daysAgo(60) },
  { id: 'u-om-mohamed', role: 'maker', full_name: 'Om Mohamed', email: 'om.mohamed@aseel.test', phone: '01011111111', status: 'active', is_verified: true, created_at: daysAgo(144) },
  { id: 'u-mona', role: 'maker', full_name: 'Mona Abdelrahman', email: 'mona.abdelrahman@aseel.test', phone: '01011111112', status: 'active', is_verified: true, created_at: daysAgo(157) },
  { id: 'u-youssef', role: 'maker', full_name: 'Youssef Ahmed', email: 'youssef.ahmed@aseel.test', phone: '01011111113', status: 'active', is_verified: true, created_at: daysAgo(540) },
  { id: 'u-hassan', role: 'maker', full_name: 'Hassan El-Fakharany', email: 'hassan.el.fakharany@aseel.test', phone: '01011111114', status: 'active', is_verified: true, created_at: daysAgo(394) },
  { id: 'u-amr', role: 'maker', full_name: 'Amr Saeed', email: 'amr.saeed@aseel.test', phone: '01011111115', status: 'active', is_verified: true, created_at: daysAgo(168) },
  { id: 'u-nawal', role: 'maker', full_name: 'Nawal Mohamed Salem', email: 'nawal.mohamed.salem@aseel.test', phone: '01011111116', status: 'active', is_verified: true, created_at: daysAgo(307) },
  { id: 'u-ibrahim', role: 'maker', full_name: 'Ibrahim Abdelaal', email: 'ibrahim.abdelaal@aseel.test', phone: '01011111117', status: 'active', is_verified: true, created_at: daysAgo(418) },
  { id: 'u-salwa', role: 'maker', full_name: 'Salwa Mahmoud', email: 'salwa.mahmoud@aseel.test', phone: '01011111118', status: 'active', is_verified: true, created_at: daysAgo(149) },
  { id: 'u-dina', role: 'maker', full_name: 'Dina Fathy', email: 'dina.fathy@aseel.test', phone: '01011111119', status: 'active', is_verified: true, created_at: daysAgo(585) },
  { id: 'u-fatma', role: 'maker', full_name: 'Fatma Hassan', email: 'fatma.hassan@aseel.test', phone: '01011111120', status: 'active', is_verified: true, created_at: daysAgo(379) },
  { id: 'u-ragab', role: 'maker', full_name: 'Ragab Ali', email: 'ragab.ali@aseel.test', phone: '01011111121', status: 'active', is_verified: true, created_at: daysAgo(229) },
  { id: 'u-khaled', role: 'maker', full_name: 'Khaled Mansour', email: 'khaled.mansour@aseel.test', phone: '01011111122', status: 'pending', is_verified: false, created_at: daysAgo(139) },
  { id: 'u-hoda', role: 'maker', full_name: 'Hoda Ibrahim', email: 'hoda.ibrahim@aseel.test', phone: '01011111123', status: 'pending', is_verified: false, created_at: daysAgo(164) },
  { id: 'u-sameh', role: 'maker', full_name: 'Sameh Adel', email: 'sameh.adel@aseel.test', phone: '01011111124', status: 'pending', is_verified: false, created_at: daysAgo(342) },
];

const makerProfiles = [
  { user_id: 'u-om-mohamed', maker_type: 'productive_family', craft: 'Pottery', city: 'Qena', governorate: 'Qena', story: 'I started learning pottery from my father when I was ten. Every piece I make carries a part of our Upper Egyptian heritage.' },
  { user_id: 'u-mona', maker_type: 'productive_family', craft: 'Pottery', city: 'Tunis Village, Fayoum', governorate: 'Faiyum', story: null },
  { user_id: 'u-youssef', maker_type: 'person_of_determination', craft: 'Pottery', city: 'Aswan', governorate: 'Aswan', story: 'My physical disability has never stopped my passion. Shaping Aswan clay takes determination, and every piece I make carries my hope and joy.' },
  { user_id: 'u-hassan', maker_type: 'artisan', craft: 'Pottery', city: 'Fustat, Cairo', governorate: 'Cairo', story: null },
  { user_id: 'u-amr', maker_type: 'person_of_determination', craft: 'Handmade Accessories', city: 'Alexandria', governorate: 'Alexandria', story: null },
  { user_id: 'u-nawal', maker_type: 'productive_family', craft: 'Textiles', city: 'El Arish, North Sinai', governorate: 'North Sinai', story: 'Sinai embroidery is more than handwork — it is a history and an identity we tell stitch by stitch. Every piece holds the spirit of Sinai.' },
  { user_id: 'u-ibrahim', maker_type: 'artisan', craft: 'Woodwork', city: 'Damietta', governorate: 'Damietta', story: null },
  { user_id: 'u-salwa', maker_type: 'productive_family', craft: 'Woodwork', city: 'Akhmim, Sohag', governorate: 'Sohag', story: null },
  { user_id: 'u-dina', maker_type: 'artisan', craft: 'Handmade Accessories', city: 'Khan El-Khalili, Cairo', governorate: 'Cairo', story: null },
  { user_id: 'u-fatma', maker_type: 'productive_family', craft: 'Textiles', city: 'Siwa', governorate: 'Matrouh', story: null },
  { user_id: 'u-ragab', maker_type: 'artisan', craft: 'Textiles', city: 'Kerdasa, Giza', governorate: 'Giza', story: null },
  { user_id: 'u-khaled', maker_type: 'artisan', craft: 'Woodwork', city: 'Damietta', governorate: 'Damietta', story: null },
  { user_id: 'u-hoda', maker_type: 'productive_family', craft: 'Textiles', city: 'Akhmim', governorate: 'Sohag', story: null },
  { user_id: 'u-sameh', maker_type: 'person_of_determination', craft: 'Pottery', city: 'Fustat, Cairo', governorate: 'Cairo', story: null },
];

const funderProfiles = [
  { user_id: 'u-karim', organization: null },
  { user_id: 'u-rania', organization: null },
  { user_id: 'u-tarek', organization: null },
];

// One accessibility_settings row per user (defaults as in the schema).
const defaultAccessibility = {
  text_size: 'default',
  high_contrast: false,
  read_aloud: false,
  reading_speed: 1.0,
  voice_commands: false,
  keyboard_navigation: false,
  onboarding_support: false,
};
const accessibilitySettings = users.map((u) => Object.assign({ user_id: u.id }, defaultAccessibility));

module.exports = { DEMO_PASSWORD, users, makerProfiles, funderProfiles, accessibilitySettings, defaultAccessibility };
