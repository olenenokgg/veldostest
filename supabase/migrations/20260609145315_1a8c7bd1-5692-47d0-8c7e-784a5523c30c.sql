
-- 1. customers per city
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_customers_city ON public.customers(city_id);

-- Backfill from existing rentals -> bikes -> locations -> cities
UPDATE public.customers c
SET city_id = sub.city_id
FROM (
  SELECT DISTINCT ON (r.customer_id) r.customer_id, l.city_id
  FROM public.rentals r
  JOIN public.bikes b ON b.id = r.bike_id
  JOIN public.locations l ON l.id = b.location_id
  WHERE r.customer_id IS NOT NULL
  ORDER BY r.customer_id, r.created_at DESC
) sub
WHERE c.id = sub.customer_id AND c.city_id IS NULL;

-- 2. product sort order
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_sort ON public.products(location_id, sort_order);

-- 3. write-offs table
CREATE TABLE IF NOT EXISTS public.product_writeoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  reason text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_writeoffs TO authenticated;
GRANT ALL ON public.product_writeoffs TO service_role;
ALTER TABLE public.product_writeoffs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff view writeoffs" ON public.product_writeoffs FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));
CREATE POLICY "manager/owner write writeoffs" ON public.product_writeoffs FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role) OR public.has_role(auth.uid(), 'manager'::app_role));
CREATE POLICY "owner delete writeoffs" ON public.product_writeoffs FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));

CREATE OR REPLACE FUNCTION public.handle_product_writeoff()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.created_by IS NULL THEN NEW.created_by := auth.uid(); END IF;
  UPDATE public.products SET stock = stock - NEW.qty WHERE id = NEW.product_id;
  IF (SELECT stock FROM public.products WHERE id = NEW.product_id) < 0 THEN
    RAISE EXCEPTION 'Недостаточно товара на складе';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_product_writeoff ON public.product_writeoffs;
CREATE TRIGGER on_product_writeoff BEFORE INSERT ON public.product_writeoffs
FOR EACH ROW EXECUTE FUNCTION public.handle_product_writeoff();
