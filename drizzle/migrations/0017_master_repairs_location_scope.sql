DROP POLICY IF EXISTS "master view all repairs" ON public.repairs;
CREATE POLICY "master view location repairs" ON public.repairs FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'repair_master'::app_role)
  AND (
    master_id = auth.uid()
    OR location_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.user_locations ul WHERE ul.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.user_locations ul WHERE ul.user_id = auth.uid() AND ul.location_id = repairs.location_id)
  )
);