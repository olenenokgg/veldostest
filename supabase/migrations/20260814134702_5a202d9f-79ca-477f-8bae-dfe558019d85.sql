ALTER TABLE public.product_sales ADD COLUMN IF NOT EXISTS unit_cost numeric;
ALTER TABLE public.sale_bike_sales ADD COLUMN IF NOT EXISTS unit_cost numeric;

UPDATE public.product_sales s
SET unit_cost = p.cost
FROM public.products p
WHERE s.product_id = p.id AND s.unit_cost IS NULL;

UPDATE public.sale_bike_sales s
SET unit_cost = b.cost
FROM public.sale_bikes b
WHERE s.sale_bike_id = b.id AND s.unit_cost IS NULL;

CREATE OR REPLACE FUNCTION public.snapshot_product_sale_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.unit_cost IS NULL THEN
    SELECT cost INTO NEW.unit_cost FROM public.products WHERE id = NEW.product_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_snapshot_product_sale_cost ON public.product_sales;
CREATE TRIGGER trg_snapshot_product_sale_cost
BEFORE INSERT ON public.product_sales
FOR EACH ROW EXECUTE FUNCTION public.snapshot_product_sale_cost();

CREATE OR REPLACE FUNCTION public.snapshot_sale_bike_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.unit_cost IS NULL THEN
    SELECT cost INTO NEW.unit_cost FROM public.sale_bikes WHERE id = NEW.sale_bike_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_snapshot_sale_bike_cost ON public.sale_bike_sales;
CREATE TRIGGER trg_snapshot_sale_bike_cost
BEFORE INSERT ON public.sale_bike_sales
FOR EACH ROW EXECUTE FUNCTION public.snapshot_sale_bike_cost();