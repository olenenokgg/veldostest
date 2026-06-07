DROP POLICY IF EXISTS "master manage own repair_parts" ON public.repair_parts;
CREATE POLICY "master manage own repair_parts"
  ON public.repair_parts
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'repair_master'::app_role)
    AND EXISTS (
      SELECT 1 FROM public.repairs r
      WHERE r.id = repair_parts.repair_id
        AND r.master_id = auth.uid()
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'repair_master'::app_role)
    AND EXISTS (
      SELECT 1 FROM public.repairs r
      WHERE r.id = repair_parts.repair_id
        AND r.master_id = auth.uid()
    )
  );

REVOKE EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.prune_rate_limits() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_repair(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_unassigned_repairs() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_masters() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bike_profit(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_has_location(uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.claim_repair(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_unassigned_repairs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_masters() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bike_profit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_location(uuid, uuid) TO authenticated;