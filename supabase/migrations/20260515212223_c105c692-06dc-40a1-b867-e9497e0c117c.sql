ALTER TABLE public.products ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_products_location ON public.products(location_id);
CREATE INDEX IF NOT EXISTS idx_bikes_location ON public.bikes(location_id);