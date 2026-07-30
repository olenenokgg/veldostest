CREATE OR REPLACE FUNCTION public.set_bike_maintenance_on_repair()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.bike_id IS NOT NULL AND NEW.status = 'in_progress' THEN
    UPDATE public.bikes
       SET status = 'maintenance',
           repair_note = COALESCE(NULLIF(NEW.description, ''), repair_note)
     WHERE id = NEW.bike_id
       AND status <> 'retired'
       AND status <> 'maintenance';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_bike_maintenance_on_repair ON public.repairs;
CREATE TRIGGER trg_set_bike_maintenance_on_repair
AFTER INSERT OR UPDATE OF bike_id, status ON public.repairs
FOR EACH ROW EXECUTE FUNCTION public.set_bike_maintenance_on_repair();

CREATE OR REPLACE FUNCTION public.auto_release_bike_after_repair()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status IN ('completed', 'paid_out')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.bike_id IS NOT NULL THEN
    UPDATE public.bikes
       SET status = 'available', repair_note = NULL
     WHERE id = NEW.bike_id AND status = 'maintenance';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_release_bike_after_repair ON public.repairs;
CREATE TRIGGER trg_auto_release_bike_after_repair
AFTER UPDATE OF status ON public.repairs
FOR EACH ROW EXECUTE FUNCTION public.auto_release_bike_after_repair();