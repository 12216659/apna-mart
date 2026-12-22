# Measurement and Size Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In shopkeeper Add / Edit product, pick a Measurement (Weight / Volume / Count) and then a Size from that measurement's list; description max 30 characters.

**Architecture:** A form-only `measure` field (never sent to the backend) drives a filtered size dropdown. `UnitField` loses free typing and takes a `measure` prop; a new `MeasureField` renders the three buttons. The saved value stays the size label (e.g. "500 g").

**Tech Stack:** Expo SDK 58, React Native, react-hook-form + zod, react-i18next, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-measurement-sizes-design.md`

## Global Constraints

- Weight: `100 g, 250 g, 500 g, 1 kg, 2 kg, 3 kg, 4 kg, 5 kg`; Volume: `100 ml, 250 ml, 500 ml, 1 L, 2 L, 3 L, 4 L, 5 L`; Count: `2 pcs, 4 pcs, 6 pcs, 12 pcs, 24 pcs`.
- One size order: Price, MRP, Description, Measurement, Size, Opening stock + Minimum stock, Visible.
- Description ≤ 30 characters, shop-created products only; backend unchanged (500).
- All strings in `src/i18n/{en,hi,te}.json` with identical keys; theme tokens only; `npm run qa` must pass.

## Review Focus

1. Editing an Apna Mart catalogue product whose description is over 30 characters must still save (the 30 limit applies to shop-created products only) — test in Task 2.
2. Editing an old product saved as "50 g" or "1 bunch": the form opens with that size shown and saves unchanged — test in Task 1/2.
3. Changing Measurement clears only sizes not in the new list (One size and every Several-size row) — test in Task 1.
4. Switching One size → Several sizes keeps the measurement and the first size — test in Task 2.
5. Size dropdown with no measurement chosen is disabled and the save error says to pick one — test in Task 2.

---

### Task 1: Measurement lists, `MeasureField`, filtered `UnitField`

**Files:**
- Modify: `frontend/src/config/constants.js` (replace `UNIT_LABELS`)
- Create: `frontend/src/components/shop/MeasureField.js`
- Modify: `frontend/src/components/shop/UnitField.js`
- Test: `frontend/src/__tests__/productSizesForm.test.js`

**Interfaces:**
- Produces: `MEASURES = { weight: [...], volume: [...], count: [...] }`, `MEASURE_KEYS = ['weight','volume','count']`, `measureOf(label: string) => 'weight'|'volume'|'count'|''` in `constants.js`.
- Produces: `<MeasureField control name="measure" sizeNames={string[]} testID />` — three `Chip`s (testIDs `${testID}-weight|volume|count`); on change sets `measure` and sets to `''` each field in `sizeNames` whose value isn't in the new list.
- Produces: `<UnitField control name measure taken onceTouched testID />` — options = `MEASURES[measure]` minus `taken`, plus the current value if it's not in the list; disabled with placeholder `shop.form.measureFirst` when no measure; no "another size" option.

- [ ] Tests: `measureOf('500 g') === 'weight'`, `measureOf('2 L') === 'volume'`, `measureOf('1 bunch') === ''`; picking Volume then opening the size dropdown shows `100 ml` and not `100 g`; picking Weight → `1 kg`, then Count clears the size.
- [ ] Run `npx jest productSizesForm` — fails; implement; passes.

### Task 2: Form wiring, order, 30-character description

**Files:**
- Modify: `frontend/src/screens/shopkeeper/ProductFormScreen.js`, `frontend/src/components/shop/SizesEditor.js`, `frontend/src/validation/shopSchemas.js`, `frontend/src/i18n/{en,hi,te}.json`
- Test: `frontend/src/__tests__/productSizesForm.test.js`, `frontend/src/__tests__/shopkeeper.test.js`

**Interfaces:**
- Consumes: Task 1.
- Form value `measure` (default `''`; `toForm` sets `measureOf(p.unitLabel || p.sizes[0].unitLabel)`); not in `productPayload` / `sizesPayload`.
- `productSchema(creating, { isCustom })`: description `.max(30)` when `isCustom`, else `.max(500)`; `productSizesSchema` description `.max(30)`. Message key `shop.v.description` → "Keep it to 30 characters."
- `SizesEditor` gets `measure` prop and passes it to each row's `UnitField`; `MeasureField` sits above `SizesEditor` with `sizeNames` = every `sizes.${i}.unitLabel`.
- New i18n: `shop.form.measure` "Measurement", `shop.form.measureWeight` "Weight", `shop.form.measureVolume` "Volume", `shop.form.measureCount` "Count", `shop.form.measureFirst` "Choose weight, volume or count first"; `shop.form.unit` → "Size", `shop.form.unitChoose` → "Choose a size"; remove `unitOther`, `unitPlaceholder` if unused.
- Description input: `maxLength={30}`, single line.

- [ ] Update existing tests that use `typeUnit` / `__other__` (drop or switch to a listed size, choosing a measure first).
- [ ] New tests: One size field order by testID position; description of 31 chars shows the error; catalogue product with long description saves; old "50 g" product opens showing "50 g" and saves; One → Several keeps measure and first size.
- [ ] Run `npm test`, `npm run lint`, `npm run qa` — all pass.

### Task 3: Check in the running app

- [ ] Web preview on port 8081, sign in as the dev shop, open Add product, screenshot One size and Several sizes.
