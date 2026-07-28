CREATE OR REPLACE FUNCTION public.auto_create_repair_on_maintenance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'maintenance'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'maintenance') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.repairs
      WHERE bike_id = NEW.id AND status = 'in_progress'
    ) THEN
      INSERT INTO public.repairs (bike_id, bike_label, description, status, master_id, location_id)
      VALUES (
        NEW.id,
        NEW.model || COALESCE(' · ' || NEW.serial_number, ''),
        COALESCE(NULLIF(NEW.repair_note, ''), 'Требуется ремонт'),
        'in_progress',
        NULL,
        NEW.location_id
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

UPDATE public.repairs r
SET location_id = b.location_id
FROM public.bikes b
WHERE r.bike_id = b.id
  AND r.location_id IS NULL
  AND b.location_id IS NOT NULL;