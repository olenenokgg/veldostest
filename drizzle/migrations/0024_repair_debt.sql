ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS is_debt boolean NOT NULL DEFAULT false;
ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS debt_paid_at timestamptz;