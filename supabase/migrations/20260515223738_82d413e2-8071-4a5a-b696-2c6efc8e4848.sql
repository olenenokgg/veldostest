ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id);
UPDATE public.repairs r SET location_id = b.location_id FROM public.bikes b WHERE r.bike_id = b.id AND r.location_id IS NULL AND b.location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_repairs_location ON public.repairs(location_id);