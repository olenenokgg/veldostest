ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS actual_address text,
  ADD COLUMN IF NOT EXISTS additional_phone text;