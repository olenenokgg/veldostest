CREATE OR REPLACE FUNCTION public.auto_release_bike_after_repair()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  has_active_rental boolean;
BEGIN
  IF NEW.status IN ('completed', 'paid_out')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.bike_id IS NOT NULL THEN

    SELECT EXISTS (
      SELECT 1 FROM public.rentals r
      WHERE r.bike_id = NEW.bike_id
        AND r.status IN ('active', 'pending', 'overdue')
        AND r.archived = false
    ) INTO has_active_rental;

    UPDATE public.bikes
       SET status = CASE WHEN has_active_rental THEN 'rented'::bike_status ELSE 'available'::bike_status END,
           repair_note = NULL
     WHERE id = NEW.bike_id AND status = 'maintenance';
  END IF;
  RETURN NEW;
END;
$function$;

UPDATE public.bikes b
   SET status = 'rented'
 WHERE b.status = 'available'
   AND EXISTS (
     SELECT 1 FROM public.rentals r
     WHERE r.bike_id = b.id
       AND r.status IN ('active', 'pending', 'overdue')
       AND r.archived = false
   );