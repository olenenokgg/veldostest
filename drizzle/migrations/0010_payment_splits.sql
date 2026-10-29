ALTER TABLE public.rentals ADD COLUMN IF NOT EXISTS payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.rental_extensions ADD COLUMN IF NOT EXISTS payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.product_sales ADD COLUMN IF NOT EXISTS payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb;