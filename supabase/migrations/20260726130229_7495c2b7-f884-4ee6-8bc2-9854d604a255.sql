CREATE OR REPLACE FUNCTION public.sync_battery_on_rental()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  all_ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'returned' THEN
      IF COALESCE(array_length(NEW.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'available'
          WHERE id = ANY(NEW.battery_ids) AND status <> 'retired';
      END IF;
    ELSIF NEW.status IN ('active','pending') THEN
      IF COALESCE(array_length(NEW.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'rented'
          WHERE id = ANY(NEW.battery_ids) AND status <> 'retired';
      END IF;
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'returned' THEN
      -- Всегда освобождаем ВСЕ связанные АКБ (и старые, и текущие),
      -- независимо от того, был ли уже статус returned ранее.
      all_ids := ARRAY(
        SELECT DISTINCT x FROM unnest(
          COALESCE(OLD.battery_ids, ARRAY[]::uuid[]) ||
          COALESCE(NEW.battery_ids, ARRAY[]::uuid[])
        ) AS x WHERE x IS NOT NULL
      );
      IF COALESCE(array_length(all_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'available'
          WHERE id = ANY(all_ids) AND status <> 'retired';
      END IF;
    ELSE
      IF COALESCE(array_length(OLD.battery_ids,1),0) > 0 THEN
        UPDATE public.batteries SET status = 'available'
          WHERE id = ANY(OLD.battery_ids)
            AND status <> 'retired'
            AND NOT (id = ANY(COALESCE(NEW.battery_ids, ARRAY[]::uuid[])));
      END IF;
      IF COALESCE(array_length(NEW.battery_ids,1),0) > 0
         AND NEW.status IN ('active','pending') THEN
        UPDATE public.batteries SET status = 'rented'
          WHERE id = ANY(NEW.battery_ids)
            AND status <> 'retired'
            AND NOT (id = ANY(COALESCE(OLD.battery_ids, ARRAY[]::uuid[])));
      END IF;
    END IF;

  ELSIF TG_OP = 'DELETE' THEN
    IF COALESCE(array_length(OLD.battery_ids,1),0) > 0 THEN
      UPDATE public.batteries SET status = 'available'
        WHERE id = ANY(OLD.battery_ids) AND status <> 'retired';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

-- Разовое исправление уже «зависших» АКБ: если АКБ числится rented,
-- но ни в одной активной аренде его нет — вернуть в свободные.
UPDATE public.batteries b
   SET status = 'available'
 WHERE b.status = 'rented'
   AND NOT EXISTS (
     SELECT 1 FROM public.rentals r
     WHERE r.status IN ('active','pending')
       AND b.id = ANY(r.battery_ids)
   );