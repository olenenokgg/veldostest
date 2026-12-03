CREATE OR REPLACE FUNCTION public.enforce_rental_user_defaults()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  is_staff_user boolean;
  computed_price numeric;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  is_staff_user := has_role(auth.uid(), 'owner'::app_role)
                 OR has_role(auth.uid(), 'manager'::app_role);
  IF NOT is_staff_user THEN
    SELECT CASE NEW.period WHEN 'week_1' THEN price_week_1 WHEN 'week_2' THEN price_week_2 WHEN 'month_1' THEN price_month_1 ELSE 0 END
      INTO computed_price FROM public.bikes WHERE id = NEW.bike_id;
    NEW.user_id := auth.uid(); NEW.created_by := auth.uid();
    NEW.amount_paid := COALESCE(computed_price, 0);
    NEW.deposit := 0; NEW.damage_charge := 0; NEW.deposit_returned := 0;
    NEW.payment_source := NULL; NEW.document_overrides := '{}'::jsonb; NEW.documents := '[]'::jsonb;
    NEW.status := 'pending'; NEW.archived := false; NEW.returned_at := NULL;
    NEW.customer_id := NULL; NEW.contract_number := NULL;
  END IF;
  RETURN NEW;
END; $function$;