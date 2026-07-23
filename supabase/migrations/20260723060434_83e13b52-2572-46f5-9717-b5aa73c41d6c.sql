ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS repair_number text;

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
      WHERE repair_number ~ '^РМ-\d+$';
    NEW.repair_number := 'РМ-' || next_num;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_repair_number ON public.repairs;
CREATE TRIGGER trg_assign_repair_number
  BEFORE INSERT ON public.repairs
  FOR EACH ROW EXECUTE FUNCTION public.assign_repair_number();

WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
    FROM public.repairs
   WHERE repair_number IS NULL OR repair_number = ''
)
UPDATE public.repairs r
   SET repair_number = 'РМ-' || o.rn
  FROM ordered o
 WHERE r.id = o.id;
