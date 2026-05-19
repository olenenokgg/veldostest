
-- 1. Prevent regular users from setting financial fields when creating rentals
CREATE OR REPLACE FUNCTION public.enforce_rental_user_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_staff_user boolean;
  computed_price numeric;
BEGIN
  is_staff_user := has_role(auth.uid(), 'owner'::app_role)
                 OR has_role(auth.uid(), 'manager'::app_role);

  IF NOT is_staff_user THEN
    SELECT CASE NEW.period
             WHEN 'week_1'  THEN price_week_1
             WHEN 'week_2'  THEN price_week_2
             WHEN 'month_1' THEN price_month_1
             ELSE 0
           END
      INTO computed_price
      FROM public.bikes WHERE id = NEW.bike_id;

    -- enforce server-side defaults
    NEW.user_id := auth.uid();
    NEW.created_by := auth.uid();
    NEW.amount_paid := COALESCE(computed_price, 0);
    NEW.deposit := 0;
    NEW.damage_charge := 0;
    NEW.deposit_returned := 0;
    NEW.payment_source := NULL;
    NEW.document_overrides := '{}'::jsonb;
    NEW.documents := '[]'::jsonb;
    NEW.status := 'active';
    NEW.archived := false;
    NEW.returned_at := NULL;
    NEW.customer_id := NULL;
    NEW.contract_number := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_rental_user_defaults ON public.rentals;
CREATE TRIGGER trg_enforce_rental_user_defaults
BEFORE INSERT ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.enforce_rental_user_defaults();

-- 2. Prevent users from updating their own balance / master_percent / id
CREATE OR REPLACE FUNCTION public.enforce_profile_protected_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT has_role(auth.uid(), 'owner'::app_role) THEN
    NEW.balance := OLD.balance;
    NEW.master_percent := OLD.master_percent;
    NEW.id := OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_protected_fields ON public.profiles;
CREATE TRIGGER trg_enforce_profile_protected_fields
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_protected_fields();

-- 3. Restrict broad bikes SELECT to staff. End-clients use SECURITY DEFINER RPC.
DROP POLICY IF EXISTS "auth view bikes" ON public.bikes;

CREATE POLICY "staff view bikes" ON public.bikes
FOR SELECT TO authenticated
USING (is_staff(auth.uid()));

-- Safe public-facing RPC: only non-sensitive columns
CREATE OR REPLACE FUNCTION public.get_available_bikes(_location_ids uuid[])
RETURNS TABLE (
  id uuid,
  model text,
  color text,
  image_url text,
  serial_number text,
  location_id uuid,
  status bike_status,
  price_week_1 numeric,
  price_week_2 numeric,
  price_month_1 numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.model, b.color, b.image_url, b.serial_number,
         b.location_id, b.status,
         b.price_week_1, b.price_week_2, b.price_month_1
  FROM public.bikes b
  WHERE b.status = 'available'
    AND (_location_ids IS NULL OR b.location_id = ANY(_location_ids));
$$;

REVOKE ALL ON FUNCTION public.get_available_bikes(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_bikes(uuid[]) TO authenticated;

-- 4. Tighten repair-master policies: prevent self-assigning to unclaimed repairs
DROP POLICY IF EXISTS "master view repairs" ON public.repairs;
DROP POLICY IF EXISTS "master update repairs" ON public.repairs;

CREATE POLICY "master view own repairs" ON public.repairs
FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'repair_master'::app_role) AND master_id = auth.uid());

CREATE POLICY "master update own repairs" ON public.repairs
FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'repair_master'::app_role) AND master_id = auth.uid())
WITH CHECK (has_role(auth.uid(), 'repair_master'::app_role) AND master_id = auth.uid());

-- Allow masters to view unassigned repairs (read-only) so they can claim them
CREATE POLICY "master view unassigned repairs" ON public.repairs
FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'repair_master'::app_role) AND master_id IS NULL);

-- Controlled claim via RPC
CREATE OR REPLACE FUNCTION public.claim_repair(_repair_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT has_role(auth.uid(), 'repair_master'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.repairs
     SET master_id = auth.uid()
   WHERE id = _repair_id AND master_id IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_repair(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_repair(uuid) TO authenticated;

-- 5. Sanity constraints on rentals
ALTER TABLE public.rentals
  DROP CONSTRAINT IF EXISTS rentals_dates_chk,
  DROP CONSTRAINT IF EXISTS rentals_amounts_nonneg_chk;

ALTER TABLE public.rentals
  ADD CONSTRAINT rentals_dates_chk
    CHECK (end_date > start_date),
  ADD CONSTRAINT rentals_amounts_nonneg_chk
    CHECK (amount_paid >= 0 AND deposit >= 0 AND damage_charge >= 0 AND deposit_returned >= 0);

ALTER TABLE public.bikes
  DROP CONSTRAINT IF EXISTS bikes_prices_nonneg_chk;
ALTER TABLE public.bikes
  ADD CONSTRAINT bikes_prices_nonneg_chk
    CHECK (price_week_1 >= 0 AND price_week_2 >= 0 AND price_month_1 >= 0 AND estimated_value >= 0);

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_price_stock_chk;
ALTER TABLE public.products
  ADD CONSTRAINT products_price_stock_chk
    CHECK (price >= 0 AND cost >= 0 AND stock >= 0);

-- 6. Revoke EXECUTE on internal trigger functions from anon/authenticated (linter warnings)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_product_sale() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_booking_paid() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_booking_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_audit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.auto_create_repair_on_maintenance() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_bike_on_rental() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_repair_part() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.auto_release_bike_after_repair() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_rental_user_defaults() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_profile_protected_fields() FROM PUBLIC, anon, authenticated;
