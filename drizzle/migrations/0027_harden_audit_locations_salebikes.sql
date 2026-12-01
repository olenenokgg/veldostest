REVOKE EXECUTE ON FUNCTION public.revert_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revert_audit(uuid) TO authenticated;

DROP POLICY IF EXISTS "auth view locations" ON public.locations;
CREATE POLICY "auth view locations" ON public.locations FOR SELECT TO authenticated
USING (
  public.has_role((select auth.uid()), 'owner'::app_role)
  OR public.user_has_location((select auth.uid()), id)
  OR NOT public.is_staff((select auth.uid()))
);

DROP POLICY IF EXISTS "auth view sale_bikes" ON public.sale_bikes;
CREATE POLICY "auth view sale_bikes" ON public.sale_bikes FOR SELECT TO authenticated
USING (
  public.has_role((select auth.uid()), 'owner'::app_role)
  OR (public.is_staff((select auth.uid())) AND (location_id IS NULL OR public.user_has_location((select auth.uid()), location_id)))
);