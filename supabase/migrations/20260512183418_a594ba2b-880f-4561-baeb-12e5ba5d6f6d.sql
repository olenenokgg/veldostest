
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS balance numeric NOT NULL DEFAULT 0;

CREATE POLICY "owner view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'owner'::app_role));

CREATE POLICY "owner update all profiles" ON public.profiles
  FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'owner'::app_role));
