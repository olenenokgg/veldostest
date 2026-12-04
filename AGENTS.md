# Architecture rules
- Employee schedules use location-scoped RLS and a minimal staff roster RPC; membership checks reuse that RPC so managers need no access to other employees' role assignments.
- Warehouse display uses `alphabeticalProducts` with Russian natural collation rather than stored manual positions so cached and newly created products share the same order.
- Rental bike replacements use `rentalBikeFields` for both editor values and regenerated documents so no characteristics leak from the previous bike.
- Rental replacement prices use `document_overrides.rentalPrice` and `rental-price.ts`, independently of received payments and extensions, so changing an agreed price does not rewrite revenue.
- Shift totals and cash balance share `src/lib/shift-report.ts` across the daily page and automatic archive so their accounting stays consistent.
- Rental deposits are separate cash liabilities, never sales revenue; legacy archive data may lack deposit totals and must remain readable.
- Split payments are stored as `payment_source = "mixed"` plus `payment_splits` [{source, amount}]; every total/commission must go through `paymentParts`/`amountBySource` in `src/lib/finance.ts` so split rows are counted per method.
- Repair tabs render the complete filtered list in a keyboard/touch/wheel-scrollable viewport with hidden scrollbars; scale only to width, never to total history height, and observe content changes rather than self-induced table resizes to preserve readability without changing the shared app shell.
- Repair income is recognised via `src/lib/repair-income.ts` (completion day, or debt payment day for credit repairs; unpaid debts excluded) in Reports, shift totals and Dashboard so all readers agree.
