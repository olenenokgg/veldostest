ALTER TABLE public.rentals ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.rentals ADD COLUMN IF NOT EXISTS user_id uuid;

CREATE POLICY "users insert own rentals" ON public.rentals
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users view own rentals" ON public.rentals
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());