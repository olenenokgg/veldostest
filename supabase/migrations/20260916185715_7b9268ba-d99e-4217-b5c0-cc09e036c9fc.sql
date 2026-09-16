CREATE OR REPLACE FUNCTION public.assign_repair_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_num int;
BEGIN
  IF NEW.repair_number IS NULL OR NEW.repair_number = '' THEN
    SELECT COALESCE(MAX((regexp_replace(repair_number, '^РМ-', ''))::int), 0) + 1
      INTO next_num
      FROM public.repairs
      WHERE repair_number ~ '^РМ-\d+$'
        AND location_id IS NOT DISTINCT FROM NEW.location_id;
    NEW.repair_number := 'РМ-' || next_num;
  END IF;
  RETURN NEW;
END;
$$;