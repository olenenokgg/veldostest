
ALTER TABLE public.bikes
  ADD COLUMN IF NOT EXISTS price_week_1 numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_week_2 numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_month_1 numeric NOT NULL DEFAULT 0;

DO $$ BEGIN
  CREATE TYPE public.booking_status AS ENUM ('pending','paid','cancelled','confirmed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bike_id uuid NOT NULL REFERENCES public.bikes(id) ON DELETE CASCADE,
  period rental_period NOT NULL,
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL,
  total numeric NOT NULL DEFAULT 0,
  status public.booking_status NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users insert own bookings" ON public.bookings;
CREATE POLICY "users insert own bookings" ON public.bookings
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users view own bookings" ON public.bookings;
CREATE POLICY "users view own bookings" ON public.bookings
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users update own bookings" ON public.bookings;
CREATE POLICY "users update own bookings" ON public.bookings
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "owner/manager all bookings" ON public.bookings;
CREATE POLICY "owner/manager all bookings" ON public.bookings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'));

-- Allow any authenticated user to browse bikes (for booking)
DROP POLICY IF EXISTS "auth view bikes" ON public.bikes;
CREATE POLICY "auth view bikes" ON public.bikes
  FOR SELECT TO authenticated USING (true);

-- Trigger: when booking becomes paid, mark bike rented
CREATE OR REPLACE FUNCTION public.handle_booking_paid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM 'paid') THEN
    NEW.paid_at := now();
    UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_booking_paid ON public.bookings;
CREATE TRIGGER trg_booking_paid BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.handle_booking_paid();

-- Also handle inserts that arrive already-paid
CREATE OR REPLACE FUNCTION public.handle_booking_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid' THEN
    NEW.paid_at := COALESCE(NEW.paid_at, now());
    UPDATE public.bikes SET status = 'rented' WHERE id = NEW.bike_id;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_booking_insert ON public.bookings;
CREATE TRIGGER trg_booking_insert BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.handle_booking_insert();
