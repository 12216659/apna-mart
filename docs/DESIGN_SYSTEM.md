# APNA MART – Design System (F0 plan)

## 00. Identity v3 – official brand palette, Home as the master reference (Dec 2026, supersedes §0 and §2 colours)

Every screen follows the Home page: one green brand header, white cards on a soft green-grey background, orange only for offers.

| Token | Value | Use |
|---|---|---|
| `primary` / `primaryDark` / `primaryTint` | `#159447` / `#107438` / `#E7F5EC` | brand green: actions, selected states, headers (`headerTop`) |
| `accent` | `#F5A623` | **offers only**: % OFF tags, deal badges, unread counts |
| `background` / `surface` | `#F5F7F5` / `#FFFFFF` | page background / cards |
| `textPrimary` / `textMuted` | `#202820` / `#727B72` | text |
| `info` / `infoTint` | `#107438` / `#E7F4EC` | info alerts and chips use brand green (no blue) |
| `imageWell`, `dealBand`, `glass`, `coverScrim`, `onPrimaryMuted` | see `colors.js` | product image wells, deal rail band, frosted buttons on green, store cover overlay, muted text on green |

- **Radius:** xs 6 · sm 8 · md 10 · lg 14 · xl 18 · `header` 28 (bottom corners of every green header) · pill. **Shadows:** `card` (cards), `soft` (search, hero cards), `raised` (bottom bars).
- **Brand header (`components/common/Header.js`):** green bar that bleeds to the screen edges and under the status bar (via `ScreenLayoutContext`, published by `Screen`), rounded bottom corners, white h1/h2 title, muted subtitle, frosted back button, `right` actions, `center` slot (Search puts its input there) and `children` (chips, search, identity). Anything inside gets on-green styling automatically through `OnBrandContext`: `IconButton`, `CartButton`, `Chip`, `Button` (ghost/secondary/outline become frosted white).
- **Auth (`AuthLayout`):** green hero with logo + wordmark, title, subtitle; the form sits on a white card overlapping the hero.
- **Cards:** borderless white with `shadows.card`; `outlined` adds a hairline. Lists of rows (cart items, profile links) sit in one card; row icons on a `primaryTint` tile.
- **Custom tops:** Home (TopBar + sticky search), store page (cover image + green scrim + identity card), Order Tracking (map + green status card), Location picker (map).
- **Motion:** `PressableScale` spring on tiles and cards; Top deals carousel auto-advances (off with reduced motion).

## 0. Identity v2 – "Fresh Kirana" (Dec 2026, supersedes §2 colours/type)

The owner asked for a fresh visual identity with quick-commerce UX (inspired by how apps like Blinkit / Swiggy Instamart work, **not** their branding). Token *names* did not change, so every screen picked it up.

| Token | Value | Use |
|---|---|---|
| `primary` / `primaryDark` / `primaryTint` | `#0F766E` / `#115E59` / `#E6F4F1` | brand teal: actions, selected states, price pills |
| `accent` / `accentTint` / `accentText` | `#F5A524` / `#FFF4DC` / `#8A5300` | marigold: savings, badges, cart count, **admin: only items waiting on a decision** |
| `background` / `surface` / `surfaceMuted` | `#F5F6F8` / `#FFFFFF` / `#F0F2F5` | cool neutrals |
| `textPrimary` / `textSecondary` / `textMuted` | `#111827` / `#4B5563` / `#6B7280` | ink text (all ≥ 4.5:1 on white) |
| `headerTop` → `headerBottom` | `#0F766E` → `#134E4A` | customer header gradient, admin sidebar |

- **Type:** Plus Jakarta Sans (400–800) for Latin; Noto Sans Telugu / Devanagari unchanged. Tight letter-spacing on headings (Latin only). New `price` variant (extra-bold 15).
- **Shape:** 16 px screen gutters; radii xs 6 · sm 8 · md 10 · lg 14 · xl 18; buttons are rounded rectangles (md); cards have a 1 px hairline border, shadows only on floating things (cart bar, sheets).
- **Quick-commerce patterns:** teal header with location + cart · search bar pinned while scrolling, cycling backend popular searches ("Search for "milk"") · product card with "x% OFF" tag on the image and an outlined **ADD** on the image corner (stepper once added) · **floating cart bar** above the tab bar on Home / Stores / Favourites and on the store page (items · total · store · View cart) · store logos as rounded squares · flat tab bar with a teal marker on the active tab.
- **Admin console:** deep-teal sidebar, ledger rows instead of card grids, tabular numbers; dashboard leads with the approvals queue and an "orders right now" pipeline bar.

## 1. Reference image analysis

Only **one** reference image exists in the project folder: `Screenshot 2026-12-02 131206.png`.
It contains three phone mock-ups (a grocery app concept). Each is described below.

### 1a. Left phone – "Groceries Collections" (category / shop listing)
- **Header:** two-line title, first line bold ("Groceries"), second line regular weight ("Collections"), ~28–30 pt, dark text, left aligned. Top-right: **green pill cart button** (cart icon + count "0", white on primary green, fully rounded).
- **Meta row:** a light pill showing "245 Items" plus a filter (sliders) icon — sits at the top of the right column.
- **Grid:** 2-column **staggered/masonry** grid. Cards have **large radius (~20 px)**, no border, **pastel tinted backgrounds** that rotate per card (mint green, peach/salmon, butter yellow, light pink, pale green).
- **Card content:** small bold title top-left (2 lines max, ~13 pt), product cut-out image centred, price bottom-left (small, bold), **small dark (near-black) rounded-square cart button** bottom-right.
- **Bottom navigation:** white bar, 5 outline icons (home, store, heart, location pin, profile). Active tab: icon turns **filled primary green**, label shown under it ("Shop"), plus a short green underline indicator. Inactive tabs show icon only.

### 1b. Centre phone – Home
- **Green header block** (solid primary green, very slight darkening toward the edges) occupying ~35% of the first viewport, with rounded integration into the content below.
- **Search row:** white fully-rounded search field (search icon, "Search…" placeholder, vertical divider, filter/sliders icon) + separate **white circular/pill cart button with count**.
- **Headline:** "Find Your Daily Grocery" – white, bold, ~20 pt, 2 lines.
- **Hero image:** cut-out vegetable photo sitting on the bottom edge of the green header, bleeding slightly over it (depth effect).
- **Category grid:** 4 columns, square tiles (~72 px) with **pastel backgrounds, radius ~12 px**, product image inside, label centred under the tile (~12 pt). Badges on tiles: red **"New"** pill (top-right) and a black pill with **cart icon + count** (item already in cart).
- **Promo banner carousel:** horizontal, wide rounded cards (radius ~14), next card peeks from the right edge.
- **Section header:** "Stores to help you save" (bold ~18 pt) + right-aligned "Show all" (secondary text, small).
- **Store row:** circular logo on light background, store name (semi-bold ~16 pt), green **bolt icon + "Delivery by 10:00am"**, then "· distance · price level"; below, tag chips: **"In-store price"** (yellow/orange highlight) and **"Low prices"** (grey text chip).
- **Bottom navigation:** same as left phone, with top-rounded corners and a soft shadow.

### 1c. Right phone – "Details" (product details)
- **Header:** large bold "Details" title left, **circular white back button with soft shadow** on the right (unusual placement – noted below).
- **Hero image card:** very light grey card, radius ~16, product photo; **discount text "10% Off" in primary green** overlaid top-right.
- **Thumbnail strip:** 4 small (~36 px) rounded-square thumbnails with pastel backgrounds.
- **Title block:** product name bold (~16 pt), store/brand subtitle in secondary grey; **price in a light-green pill with green text** right-aligned.
- **Stats row:** light grey rounded panel with 4 small label/value columns + an info icon (in the image these are recipe stats – active time, servings, calories).
- **Description:** small grey label, body text in secondary colour, comfortable line height.
- **Bottom action bar:** light grey full-width pill with "Buy Now" text left and a **green pill cart button** on the right.

### 1d. Overall visual language extracted
| Aspect | Observation |
|---|---|
| Typeface | Geometric sans-serif with rounded, open forms (very close to **Urbanist / Outfit**). Bold headings, regular/light body. |
| Colour | White surfaces, single strong green accent, pastel tints for category/product backgrounds, orange/yellow used sparingly for highlights. Matches the brand palette given in the prompt. |
| Radius | Large and consistent: tiles 12, cards 16–20, buttons/search/chips fully rounded (pill). |
| Elevation | Very soft, diffuse shadows only on floating elements (cart button, back button, bottom nav). Cards are mostly flat with tinted fills. |
| Spacing | Generous: ~16–20 px screen padding, 12 px grid gaps, airy sections. |
| Icons | Thin/regular outline line icons (Feather/Lucide-like), filled variant for active state. |
| Imagery | High-quality cut-out product photography on pastel backgrounds. |

### 1e. Conflicts between image and prompt (how I will resolve them)
| Image shows | Prompt says | Resolution (prompt rule: image wins visuals, text wins function) |
|---|---|---|
| `$` prices, `mi` distances | Indian product, per-store service range | ₹ via `formatCurrency` (en-IN), metres/km via `formatDistance`. |
| Tabs: Home, Shop, Favourites, **Location**, Profile | Tabs: Home, Categories/Stores, **Orders**, Favourites, Profile | **Question Q2** – I recommend the prompt's tabs with the image's tab styling. |
| "Delivery by 10:00am", "In-store price" | No fake delivery times | Shown **only** when backend returns those fields; otherwise hidden. |
| Recipe stats (time, servings, calories) on Details | Product details: stock, brand, unit, store | Same stats-panel *style*, filled with stock status, unit/pack size, brand, store. |
| Back button on the right | — | **Question Q3** – I recommend back button on the left (platform convention, accessibility), keeping the circular white style. |
| "Buy Now" bar | Add to Cart flow | Bar reads "Add to Cart" with quantity stepper; no direct-buy. |
| Cart on Home is a white pill on green | Cart icon in header everywhere | Kept: white pill on green headers, green pill on white headers (exactly as the image does). |

## 2. Tokens

### Colours (`src/theme/colors.js`)
```
primary        #159447   brand green (buttons, active tab, price pills)
primaryDark    #107438   pressed states, header gradient edge
primaryTint    #E6F4EC   light-green pill bg (price pill, selected chips)
accent         #F5A623   orange (offers, "In-store price" style highlight, warnings)
accentTint     #FFF3DC
background     #F5F7F5
surface        #FFFFFF
surfaceMuted   #F1F3F1   stats panel, bottom action bar, search on white
textPrimary    #202820
textSecondary  #727B72
textOnPrimary  #FFFFFF
border         #E3E7E3
danger         #D64545   "New" badge, errors, cancelled
success        #159447
info           #2F80ED
dark           #1E1F1E   small cart buttons on cards, count badges
pastel: mint #DFF5E1, peach #FDE3D6, butter #FFF2C9, pink #FCE1E4, sky #DDEBFA, lilac #ECE3FA
```
Pastels are assigned deterministically from the category/product id (not random per render). Contrast: all text pairs ≥ 4.5:1 (textSecondary on white = 4.6:1 – checked in F1).

### Typography (`src/theme/typography.js`)
- Family: **Urbanist** (via `@expo-google-fonts/urbanist`) for Latin; **Noto Sans Telugu** and **Noto Sans Devanagari** as fallbacks when language is te/hi (Urbanist has no Indic glyphs). – **Question Q4**.
- Scale: display 28/34 bold · h1 22/28 bold · h2 18/24 semibold · h3 16/22 semibold · body 14/20 regular · bodySm 13/18 · caption 12/16 · micro 10/14. All honour dynamic text (`allowFontScaling`, max multiplier 1.3 on dense rows).

### Spacing, radius, shadows
- Spacing: 4-pt scale `xxs 2, xs 4, sm 8, md 12, lg 16, xl 20, xxl 24, xxxl 32`. Screen padding = 20.
- Radius: `sm 8, md 12 (tiles), lg 16 (cards), xl 20 (collection cards), pill 999`.
- Shadows: `soft` (floating buttons, bottom nav – y 4, blur 12, 8% black), `card` (y 2, blur 8, 6%), `none`. Android uses matching `elevation`.
- Touch targets ≥ 44×44.
- Glassmorphism: only on the map overlay cards (tracking/location) via `expo-blur`; nowhere else.
- Motion: 150–250 ms ease-out; splash logo fade/scale; bottom-sheet spring; no decorative looping animation.

## 3. Component list (built in F1, reused everywhere)

**common/**: `Screen` (safe-area + background + offline banner slot), `Header` (title / back / right actions / cart badge), `Button` (primary, secondary, outline, ghost, danger; sizes; loading; disabled), `IconButton` (circular white w/ shadow, pill), `Input` (label, error, left/right icon, password toggle), `OtpInput`, `SearchBar` (with filter slot), `Card`, `Chip`/`Tag`, `Badge` (count, "New", status), `Modal`/`ConfirmDialog`, `BottomSheet`, `Toast`, `Loader`, `Skeleton` (+ presets), `EmptyState`, `ErrorState` (retry), `OfflineBanner`, `Divider`, `SectionHeader` ("Show all"), `Avatar`, `TabBar` (custom bottom tabs matching image), `SegmentedTabs` (order tabs), `ListItem`, `ImageWithFallback`.

**store/**: `StoreCard` (row variant from image + large card variant), `StoreHeader`, `StoreInfoPanel`, `DeliveryMethodSelector`, `OpenStatusBadge`, `RadiusNotice` ("Each store delivers within its own range…").

**product/**: `ProductCard` (grid tile w/ pastel bg + dark cart button), `CategoryTile` (4-col tile), `CollectionCard` (masonry card), `ProductSheet`, `QuantityStepper`, `PricePill`, `StockBadge`, `ImageGallery`.

**order/**: `OrderCard`, `OrderTimeline`, `StatusBadge`, `PriceBreakdown`, `CartSummaryBar` (fixed above tab bar), `OtpDisplay`.

**map/**: `MapView` (provider wrapper), `LocationPin` (draggable), `StoreMarker`, `PartnerMarker`, `RouteLine`, `MapOverlayCard` (glass).

**admin/** (responsive): `DataTable`, `StatCard`, `FilterBar`, `ResponsiveLayout` (sidebar ≥ 1024 px, drawer on mobile), `DateRangePicker`.
