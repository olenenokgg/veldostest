CREATE OR REPLACE FUNCTION public.release_repair(_repair_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _repair_id IS NULL THEN
    RAISE EXCEPTION 'invalid_input';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF NOT has_role(auth.uid(), 'repair_master'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.repairs
     SET master_id = NULL
   WHERE id = _repair_id
     AND master_id = auth.uid()
     AND status = 'in_progress';
END;
$$;