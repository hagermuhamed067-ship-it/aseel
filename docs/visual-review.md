# Visual review against the Final Design (Aseel-Final-Design_1.pdf, 47 pages)

Compared on 2026-11-27, page by page, with the app running on the demo data. Data stays dynamic; only layout and wording follow the design.
The October wireframes (`aseel-all-screens.svg`, `aseel-preview.png`) are older and are not used.

## Phase 1 — shared layout and public pages
- [x] Every page: floating **Accessibility** button (bottom right) that opens the settings panel; the panel also has Read this page / Voice command (pp. 1–47).
- [x] Header toolbar: text-size button shows **A+** (p. 6).
- [x] Sign-in pages (pp. 1–5): no top bar; only the side image + the floating Accessibility button. Register: the accessibility-support checkbox sits inside the craft box; no asterisks, no extra hints. Check-your-inbox: no envelope icon / extra line.
- [x] Home (p. 6): add **"A marketplace with a mission."** (3 cards) after the hero and **"Objects with a soul."** before the stories; no fee note under the featured pieces; narrower hero title.
- [x] Shop (p. 9): crafts + search only. Search results (p. 10): 4-column grid, "N pieces found for “q” · Back to all crafts", no filters. No-results state (p. 24).
- [x] Category (pp. 11–14): 4-column grid, 24 per page, "Showing a–b of n pieces · Sort by" next to the title.
- [x] Product card: photo, name, "by maker", price only.
- [x] Product (pp. 15–16): "N in stock · ships in 2–3 days"; shipping on one line; buttons "See it in the virtual exhibition" + "Save"; story quote signed "— Maker"; the Qena jug has no AR in the design data.
- [x] Exhibition (p. 17): the full-screen 360° room with "← Back to Aseel".
- [x] 404 (p. 18): vase icon, "ERROR 404 · Page not found", "Go to the home page" / "Visit the shop".
- [x] Accessibility settings (p. 8): "Make Aseel work your way.", cards, voice-command chips, **Live preview** product card, "Apply settings" / "Reset to default".

## Phase 2 — Customer portal (pp. 19–27)
- [x] Buyer pages in a **Customer portal** with sidebar: Overview, Orders & tracking, Favorites, Cart, Shop, Exhibition, Accessibility; sidebar foot: A+ tools, avatar, name, role, Log out (no top bar).
- [x] Cart (p. 19): one list (Product | Quantity · Total, delete icon); Order summary with Subtotal, Ship to, Shipping (standard, 3–5 working days), promo + Remove code, fee note, Proceed to checkout, "Pay by card (Visa, Mastercard, Meeza), mobile wallet or Fawry".
- [x] Checkout (pp. 20, 22, 23): steps "1 · Cart — 2 · Shipping & payment — 3 · Confirmation"; prefilled address form with governorate select; shipping + payment methods as side-by-side tiles; "Your order" with thumbnails; "Place order · EGP …".
- [x] Card page (p. 21): centered "Secure card payment  EGP …", "Order #… · Visa, Mastercard or Meeza", "Pay later or cancel this order".
- [x] Overview (p. 25): "Welcome back, Name" + Continue shopping; tracking card for the latest active order (4 steps + parcel table); order history table; favorites.
- [x] Order details (p. 26) and thank-you (p. 27): Payment / Delivery badges, parcel cards with inline rating, Summary box, dark "Pay with Fawry" banner, Cancel box.

## Phase 3 — Artisan portal (pp. 28–37)
- [x] Sidebar like the design (ARTISAN PORTAL; tools, name, maker type · city, Log out at the foot).
- [x] Dashboard: 3 stats + 3 action cards + latest orders with thumbnails and "Mark as shipped".
- [x] My products: table with Edit only. Add product: two columns, dark AI assistant panel with margin slider, "Preview in the shop", price line "price + fee = buyers pay", Save draft / Publish product at the top.
- [x] Orders: one list of cards (no tabs). Earnings: 3 stats + payouts table.
- [x] Micro-funding: current request card with amount at the right, request table, dark "If your request is funded" box. Incubator: featured lesson hero + topic chips + lesson cards.

## Phase 4 — Funder portal (pp. 38–41) and Admin panel (pp. 42–47)
- [x] Funder: 4 stats, funding policy, open applications rows with maker-type chips, investments table on the dashboard; review page with dark Your return / Your decision boxes and three buttons; transfer box.
- [x] Admin overview: 4 stats, Needs your attention list, Sales by category bars, fee/return tiles, recent orders.
- [x] Users: chips (Pending approval, Artisans and families, Buyers, Funders and supporters, Everyone) + search. Products: 4 stats + craft chips + table with Archive. Orders and payouts: 4 stats, "Needs action / All orders", order cards with maker rows and actions. Funding: policy + one table with actions. Content and revenue: fee tiles incl. Premium/Sponsorships "Not launched", fees by month, promo codes, messages, lessons.
