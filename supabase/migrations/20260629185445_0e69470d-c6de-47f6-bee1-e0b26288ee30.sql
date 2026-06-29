
DROP POLICY IF EXISTS "update own profile" ON public.profiles;

CREATE POLICY "update own profile" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid())
WITH CHECK (
  id = auth.uid()
  AND master_percent IS NOT DISTINCT FROM (SELECT p.master_percent FROM public.profiles p WHERE p.id = auth.uid())
  AND balance IS NOT DISTINCT FROM (SELECT p.balance FROM public.profiles p WHERE p.id = auth.uid())
);
