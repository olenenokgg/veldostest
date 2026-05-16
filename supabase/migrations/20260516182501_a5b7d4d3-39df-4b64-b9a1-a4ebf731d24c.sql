
ALTER TABLE public.bikes
  ADD COLUMN IF NOT EXISTS color text,
  ADD COLUMN IF NOT EXISTS estimated_value numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS battery_count integer NOT NULL DEFAULT 0;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS passport_series_number text,
  ADD COLUMN IF NOT EXISTS passport_issued_by text,
  ADD COLUMN IF NOT EXISTS passport_issued_date date,
  ADD COLUMN IF NOT EXISTS registration_address text;
