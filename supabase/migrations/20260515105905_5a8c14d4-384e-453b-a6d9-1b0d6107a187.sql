
ALTER TABLE public.rentals
  ADD COLUMN IF NOT EXISTS contract_number text,
  ADD COLUMN IF NOT EXISTS payment_source text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS deposit numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_returned numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS damage_charge numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS documents jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.bikes
  ADD COLUMN IF NOT EXISTS frame_number text,
  ADD COLUMN IF NOT EXISTS motor_number text,
  ADD COLUMN IF NOT EXISTS iot_module text,
  ADD COLUMN IF NOT EXISTS repair_note text;

ALTER TABLE public.repairs
  ADD COLUMN IF NOT EXISTS customer_phone text,
  ADD COLUMN IF NOT EXISTS discount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_override numeric;

INSERT INTO storage.buckets (id, name, public)
VALUES ('rental-docs', 'rental-docs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "staff read rental-docs" ON storage.objects;
CREATE POLICY "staff read rental-docs" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'rental-docs' AND public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "staff upload rental-docs" ON storage.objects;
CREATE POLICY "staff upload rental-docs" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'rental-docs' AND public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "staff delete rental-docs" ON storage.objects;
CREATE POLICY "staff delete rental-docs" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'rental-docs' AND public.is_staff(auth.uid()));

CREATE OR REPLACE FUNCTION public.bike_profit(_bike_id uuid)
RETURNS TABLE(rentals_total numeric, repairs_total numeric, profit numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    COALESCE((SELECT SUM(amount_paid) FROM public.rentals WHERE bike_id = _bike_id), 0) AS rentals_total,
    COALESCE((SELECT SUM(parts_cost + labor_cost) FROM public.repairs WHERE bike_id = _bike_id AND status IN ('completed','paid_out')), 0) AS repairs_total,
    COALESCE((SELECT SUM(amount_paid) FROM public.rentals WHERE bike_id = _bike_id), 0)
      - COALESCE((SELECT SUM(parts_cost) FROM public.repairs WHERE bike_id = _bike_id AND status IN ('completed','paid_out')), 0) AS profit;
$$;
REVOKE ALL ON FUNCTION public.bike_profit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bike_profit(uuid) TO authenticated;
