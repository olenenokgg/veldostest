
ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS master_locked boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.claim_repair(_repair_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _repair_id IS NULL THEN RAISE EXCEPTION 'invalid_input'; END IF;
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT has_role(auth.uid(), 'repair_master'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.repairs
     SET master_id = auth.uid(), master_locked = false
   WHERE id = _repair_id
     AND status = 'in_progress'
     AND master_locked = false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_repair(_repair_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _repair_id IS NULL THEN RAISE EXCEPTION 'invalid_input'; END IF;
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT has_role(auth.uid(), 'repair_master'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.repairs
     SET master_id = NULL
   WHERE id = _repair_id
     AND master_id = auth.uid()
     AND status = 'in_progress'
     AND master_locked = false;
END;
$function$;

DROP POLICY IF EXISTS "masters view assigned customers" ON public.customers;
CREATE POLICY "masters view repair customers" ON public.customers
FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'repair_master'::app_role)
  AND EXISTS (SELECT 1 FROM public.repairs r WHERE r.customer_id = customers.id)
);
