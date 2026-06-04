-- 1) Cascade delete of repair_parts when a repair is deleted; the existing
-- handle_repair_part_delete trigger will restore stock for each part row.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'repair_parts_repair_id_fkey'
  ) THEN
    ALTER TABLE public.repair_parts
      ADD CONSTRAINT repair_parts_repair_id_fkey
      FOREIGN KEY (repair_id) REFERENCES public.repairs(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 2) Numbered batteries inventory (N1, N2, ...)
CREATE TABLE IF NOT EXISTS public.batteries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  type text NOT NULL DEFAULT '60V21Ah',
  status text NOT NULL DEFAULT 'available',
  location_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.batteries TO authenticated;
GRANT ALL ON public.batteries TO service_role;
ALTER TABLE public.batteries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff view batteries" ON public.batteries;
CREATE POLICY "staff view batteries" ON public.batteries
  FOR SELECT TO authenticated USING (is_staff(auth.uid()));

DROP POLICY IF EXISTS "owner/manager manage batteries" ON public.batteries;
CREATE POLICY "owner/manager manage batteries" ON public.batteries
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role))
  WITH CHECK (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role));

-- 3) Link rentals to specific battery units
ALTER TABLE public.rentals
  ADD COLUMN IF NOT EXISTS battery_ids uuid[] NOT NULL DEFAULT '{}';

-- 4) Auto sync battery status when a rental is created / updated / deleted
CREATE OR REPLACE FUNCTION public.sync_battery_on_rental()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(array_length(NEW.battery_ids,1),0) > 0
       AND NEW.status IN ('active','pending') THEN
      UPDATE public.batteries SET status = 'rented' WHERE id = ANY(NEW.battery_ids);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'returned' AND OLD.status IS DISTINCT FROM 'returned' THEN
      IF COALESCE(array_length(OLD.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'available' WHERE id = ANY(OLD.battery_ids);
      END IF;
    ELSE
      IF COALESCE(array_length(OLD.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'available'
          WHERE id = ANY(OLD.battery_ids)
            AND NOT (id = ANY(COALESCE(NEW.battery_ids, ARRAY[]::uuid[])));
      END IF;
      IF COALESCE(array_length(NEW.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'rented'
          WHERE id = ANY(NEW.battery_ids)
            AND NOT (id = ANY(COALESCE(OLD.battery_ids, ARRAY[]::uuid[])));
      END IF;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF COALESCE(array_length(OLD.battery_ids,1),0) > 0 THEN
      UPDATE public.batteries SET status = 'available' WHERE id = ANY(OLD.battery_ids);
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;

DROP TRIGGER IF EXISTS trg_sync_battery_on_rental ON public.rentals;
CREATE TRIGGER trg_sync_battery_on_rental
  AFTER INSERT OR UPDATE OR DELETE ON public.rentals
  FOR EACH ROW EXECUTE FUNCTION public.sync_battery_on_rental();