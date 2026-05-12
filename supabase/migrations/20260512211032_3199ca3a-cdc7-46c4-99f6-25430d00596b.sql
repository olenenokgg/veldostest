
ALTER TABLE public.repairs
  ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id),
  ADD COLUMN IF NOT EXISTS parts_qty integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.handle_repair_part()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND COALESCE(NEW.parts_qty,0) > 0 THEN
    UPDATE public.products SET stock = stock - NEW.parts_qty WHERE id = NEW.product_id;
    IF (SELECT stock FROM public.products WHERE id = NEW.product_id) < 0 THEN
      RAISE EXCEPTION 'Недостаточно товара на складе';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_repair_part ON public.repairs;
CREATE TRIGGER trg_repair_part
AFTER INSERT ON public.repairs
FOR EACH ROW EXECUTE FUNCTION public.handle_repair_part();
