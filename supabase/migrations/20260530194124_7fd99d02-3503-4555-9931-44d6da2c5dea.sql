
CREATE TABLE IF NOT EXISTS public.repair_parts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repair_id uuid NOT NULL REFERENCES public.repairs(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  unit_cost numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.repair_parts TO authenticated;
GRANT ALL ON public.repair_parts TO service_role;

ALTER TABLE public.repair_parts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner all repair_parts" ON public.repair_parts;
CREATE POLICY "owner all repair_parts" ON public.repair_parts
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));

DROP POLICY IF EXISTS "manager manage repair_parts" ON public.repair_parts;
CREATE POLICY "manager manage repair_parts" ON public.repair_parts
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role));

DROP POLICY IF EXISTS "master manage own repair_parts" ON public.repair_parts;
CREATE POLICY "master manage own repair_parts" ON public.repair_parts
  FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'repair_master'::app_role)
    AND EXISTS (SELECT 1 FROM public.repairs r WHERE r.id = repair_id AND r.master_id = auth.uid())
  )
  WITH CHECK (
    has_role(auth.uid(), 'repair_master'::app_role)
    AND EXISTS (SELECT 1 FROM public.repairs r WHERE r.id = repair_id AND (r.master_id = auth.uid() OR r.master_id IS NULL))
  );

CREATE INDEX IF NOT EXISTS idx_repair_parts_repair_id ON public.repair_parts(repair_id);
CREATE INDEX IF NOT EXISTS idx_repair_parts_product_id ON public.repair_parts(product_id);

CREATE OR REPLACE FUNCTION public.handle_repair_part_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.products SET stock = stock - NEW.qty WHERE id = NEW.product_id;
  IF (SELECT stock FROM public.products WHERE id = NEW.product_id) < 0 THEN
    RAISE EXCEPTION 'Недостаточно товара на складе';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_repair_part_insert ON public.repair_parts;
CREATE TRIGGER trg_repair_part_insert
  AFTER INSERT ON public.repair_parts
  FOR EACH ROW EXECUTE FUNCTION public.handle_repair_part_insert();

CREATE OR REPLACE FUNCTION public.handle_repair_part_delete()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.products SET stock = stock + OLD.qty WHERE id = OLD.product_id;
  RETURN OLD;
END; $$;

DROP TRIGGER IF EXISTS trg_repair_part_delete ON public.repair_parts;
CREATE TRIGGER trg_repair_part_delete
  AFTER DELETE ON public.repair_parts
  FOR EACH ROW EXECUTE FUNCTION public.handle_repair_part_delete();

-- Restore legacy single-product stock on repair delete (new parts handled by cascade+delete trigger)
CREATE OR REPLACE FUNCTION public.handle_repair_delete_restore_stock()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.product_id IS NOT NULL AND COALESCE(OLD.parts_qty, 0) > 0 THEN
    UPDATE public.products SET stock = stock + OLD.parts_qty WHERE id = OLD.product_id;
  END IF;
  RETURN OLD;
END; $$;

DROP TRIGGER IF EXISTS trg_repair_delete_restore_stock ON public.repairs;
CREATE TRIGGER trg_repair_delete_restore_stock
  BEFORE DELETE ON public.repairs
  FOR EACH ROW EXECUTE FUNCTION public.handle_repair_delete_restore_stock();
