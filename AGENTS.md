# Architecture rules
- Shift totals and cash balance share `src/lib/shift-report.ts` across the daily page and automatic archive so their accounting stays consistent.
- Rental deposits are separate cash liabilities, never sales revenue; legacy archive data may lack deposit totals and must remain readable.
- Split payments are stored as `payment_source = "mixed"` plus `payment_splits` [{source, amount}]; every total/commission must go through `paymentParts`/`amountBySource` in `src/lib/finance.ts` so split rows are counted per method.
