ALTER POLICY "Owner view shift reports" ON public.shift_reports TO authenticated USING (
  (select public.has_role((select auth.uid()), 'owner'::public.app_role))
  OR (
    location_id = '49a7a7ec-3194-4982-8b0e-3af713a6c0eb'::uuid
    AND (select public.has_role((select auth.uid()), 'manager'::public.app_role))
    AND location_id IN (select ul.location_id from public.user_locations ul where ul.user_id = (select auth.uid()))
  )
);