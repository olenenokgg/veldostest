
-- Master percent setting on profile
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS master_percent numeric NOT NULL DEFAULT 0;

-- Trigger: keep bikes.status in sync with rentals
CREATE OR REPLACE FUNCTION public.sync_bike_on_rental()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'active' THEN
      UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'returned' AND OLD.status IS DISTINCT FROM 'returned' THEN
      UPDATE public.bikes SET status = 'available' WHERE id = NEW.bike_id;
    ELSIF NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
      UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_bike_on_rental_ins ON public.rentals;
CREATE TRIGGER trg_sync_bike_on_rental_ins
AFTER INSERT ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_bike_on_rental();

DROP TRIGGER IF EXISTS trg_sync_bike_on_rental_upd ON public.rentals;
CREATE TRIGGER trg_sync_bike_on_rental_upd
AFTER UPDATE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_bike_on_rental();
