
-- 1. Repair masters: remove policy that exposed customer_phone on unassigned repairs
DROP POLICY IF EXISTS "master view unassigned repairs" ON public.repairs;

-- New RPC for masters: returns unassigned repairs WITHOUT customer_phone
CREATE OR REPLACE FUNCTION public.get_unassigned_repairs()
RETURNS TABLE(
  id uuid,
  bike_id uuid,
  bike_label text,
  customer_id uuid,
  description text,
  status repair_status,
  parts_cost numeric,
  labor_cost numeric,
  discount numeric,
  total_override numeric,
  parts_qty integer,
  product_id uuid,
  master_note text,
  payment_source text,
  location_id uuid,
  completed_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id, r.bike_id, r.bike_label, r.customer_id, r.description, r.status,
    r.parts_cost, r.labor_cost, r.discount, r.total_override, r.parts_qty,
    r.product_id, r.master_note, r.payment_source, r.location_id,
    r.completed_at, r.created_at
  FROM public.repairs r
  WHERE r.master_id IS NULL
    AND public.has_role(auth.uid(), 'repair_master'::app_role);
$$;

REVOKE EXECUTE ON FUNCTION public.get_unassigned_repairs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unassigned_repairs() TO authenticated;

-- 2. REVOKE EXECUTE on all custom SECURITY DEFINER functions from anonymous role.
-- These functions are only meant for signed-in users.
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_masters() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_available_bikes(uuid[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_repair(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bike_profit(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_has_location(uuid, uuid) FROM PUBLIC, anon;

-- Ensure authenticated still has EXECUTE
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_masters() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_available_bikes(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_repair(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bike_profit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_location(uuid, uuid) TO authenticated;

-- 3. Hardened claim_repair: add explicit validation
CREATE OR REPLACE FUNCTION public.claim_repair(_repair_id uuid)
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
     SET master_id = auth.uid()
   WHERE id = _repair_id AND master_id IS NULL;
END;
$$;
