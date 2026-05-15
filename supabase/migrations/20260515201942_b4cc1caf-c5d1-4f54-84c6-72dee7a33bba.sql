
CREATE OR REPLACE FUNCTION public.auto_release_bike_after_repair()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
FOR EACH ROW
EXECUTE FUNCTION public.auto_release_bike_after_repair();
