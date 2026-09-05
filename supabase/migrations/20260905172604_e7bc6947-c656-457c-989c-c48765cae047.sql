ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_sku_key;
CREATE UNIQUE INDEX IF NOT EXISTS products_location_sku_key ON public.products (location_id, sku) WHERE sku IS NOT NULL;