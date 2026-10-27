# Architecture rules
- Shift totals and cash balance share `src/lib/shift-report.ts` across the daily page and automatic archive so their accounting stays consistent.
- Rental deposits are separate cash liabilities, never sales revenue; legacy archive data may lack deposit totals and must remain readable.