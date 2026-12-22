# Add product: Measurement and Size (2026-12-22)

**Why:** shopkeepers pick a product's size from a short, clean list instead of one mixed list with free typing, and descriptions stay short.

**Scope:** shopkeeper Add / Edit product, shop-created products only (catalogue products show only price, MRP and minimum stock; unchanged). Both One size and Several sizes.

**One size, field order:** Price, MRP, Description (max 30 characters), Measurement, Size, Opening stock (new products only) + Minimum stock, Visible.

**Measurement:** three tap buttons, one can be picked: Weight, Volume, Count.

**Size lists** (dropdown, filtered by measurement; no "type your own"):
- Weight: 100 g, 250 g, 500 g, 1 kg, 2 kg, 3 kg, 4 kg, 5 kg
- Volume: 100 ml, 250 ml, 500 ml, 1 L, 2 L, 3 L, 4 L, 5 L
- Count: 2 pcs, 4 pcs, 6 pcs, 12 pcs, 24 pcs

**Several sizes:** Measurement chosen once above the sizes; every row's Size dropdown offers that measurement's list, without sizes other rows already use.

**Rules:**
- Size dropdown is disabled until a measurement is picked.
- Changing the measurement clears sizes that aren't in the new list.
- Editing an older product: the measurement is worked out from its saved size; a saved size not in the lists (e.g. "50 g") stays shown until changed.
- Description limit of 30 is checked in the app only (backend keeps 500), so no backend deploy.
- Measurement is not saved on the backend; it's only a form helper.

**Approaches considered:** (1) a Measurement form field plus a size dropdown filtered by it (chosen: small, keeps the saved data as today's size label); (2) save measurement and amount separately on the backend (rejected: needs a migration and deploy for no customer-visible gain).
