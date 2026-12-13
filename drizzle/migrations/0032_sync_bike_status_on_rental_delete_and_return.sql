CREATE OR REPLACE FUNCTION public.sync_bike_on_rental()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('active','pending') THEN
      UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'returned' AND OLD.status IS DISTINCT FROM 'returned' THEN
      -- A bike under repair or still held by another open contract keeps its status.
      UPDATE public.bikes b SET status = 'available'
       WHERE b.id = NEW.bike_id AND b.status = 'rented'
         AND NOT EXISTS (SELECT 1 FROM public.rentals r WHERE r.bike_id = b.id AND r.id <> NEW.id AND r.status IN ('active','pending','overdue'));
    ELSIF NEW.status IN ('active','pending') AND OLD.status IS DISTINCT FROM NEW.status THEN
      UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('active','pending','overdue') THEN
      UPDATE public.bikes b SET status = 'available'
       WHERE b.id = OLD.bike_id AND b.status = 'rented'
         AND NOT EXISTS (SELECT 1 FROM public.rentals r WHERE r.bike_id = b.id AND r.status IN ('active','pending','overdue'));
    END IF;
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_bike_on_rental_del ON public.rentals;
CREATE TRIGGER trg_sync_bike_on_rental_del
AFTER DELETE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_bike_on_rental();