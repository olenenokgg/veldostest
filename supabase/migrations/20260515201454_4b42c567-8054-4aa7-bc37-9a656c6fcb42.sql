
-- Trigger: auto-create repair when bike goes to maintenance
CREATE OR REPLACE FUNCTION public.auto_create_repair_on_maintenance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'maintenance'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'maintenance') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.repairs
      WHERE bike_id = NEW.id AND status = 'in_progress'
    ) THEN
      INSERT INTO public.repairs (bike_id, bike_label, description, status, master_id)
      VALUES (
        NEW.id,
        NEW.model || COALESCE(' · ' || NEW.serial_number, ''),
        COALESCE(NULLIF(NEW.repair_note, ''), 'Требуется ремонт'),
        'in_progress',
        NULL
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_repair_on_maintenance ON public.bikes;
CREATE TRIGGER trg_auto_repair_on_maintenance
AFTER INSERT OR UPDATE OF status ON public.bikes
FOR EACH ROW
EXECUTE FUNCTION public.auto_create_repair_on_maintenance();

-- Allow masters to see and claim unassigned repairs
DROP POLICY IF EXISTS "master view own repairs" ON public.repairs;
CREATE POLICY "master view repairs"
ON public.repairs FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'repair_master'::app_role)
  AND (master_id = auth.uid() OR master_id IS NULL)
);

DROP POLICY IF EXISTS "master update own repairs" ON public.repairs;
CREATE POLICY "master update repairs"
ON public.repairs FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'repair_master'::app_role)
  AND (master_id = auth.uid() OR master_id IS NULL)
)
WITH CHECK (
  has_role(auth.uid(), 'repair_master'::app_role)
  AND (master_id = auth.uid() OR master_id IS NULL)
);
