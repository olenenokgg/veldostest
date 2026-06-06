
-- =====================================================================
-- Server-side input validation via CHECK constraints + hardened trigger.
-- All constraints added NOT VALID so pre-existing rows are not affected,
-- but every new INSERT / UPDATE is validated at the database level.
-- =====================================================================

-- ---------- customers ----------
ALTER TABLE public.customers
  ADD CONSTRAINT customers_full_name_len CHECK (char_length(full_name) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT customers_phone_len CHECK (phone IS NULL OR char_length(phone) <= 32) NOT VALID,
  ADD CONSTRAINT customers_phone_fmt CHECK (phone IS NULL OR phone ~ '^[0-9+()\-\s]{3,32}$') NOT VALID,
  ADD CONSTRAINT customers_additional_phone_len CHECK (additional_phone IS NULL OR char_length(additional_phone) <= 32) NOT VALID,
  ADD CONSTRAINT customers_additional_phone_fmt CHECK (additional_phone IS NULL OR additional_phone ~ '^[0-9+()\-\s]{3,32}$') NOT VALID,
  ADD CONSTRAINT customers_passport_series_len CHECK (passport_series_number IS NULL OR char_length(passport_series_number) <= 64) NOT VALID,
  ADD CONSTRAINT customers_passport_type_len CHECK (passport_type IS NULL OR char_length(passport_type) <= 64) NOT VALID,
  ADD CONSTRAINT customers_passport_issued_by_len CHECK (passport_issued_by IS NULL OR char_length(passport_issued_by) <= 500) NOT VALID,
  ADD CONSTRAINT customers_reg_addr_len CHECK (registration_address IS NULL OR char_length(registration_address) <= 500) NOT VALID,
  ADD CONSTRAINT customers_act_addr_len CHECK (actual_address IS NULL OR char_length(actual_address) <= 500) NOT VALID,
  ADD CONSTRAINT customers_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000) NOT VALID;

-- ---------- profiles ----------
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_full_name_len CHECK (full_name IS NULL OR char_length(full_name) <= 200) NOT VALID,
  ADD CONSTRAINT profiles_balance_range CHECK (balance BETWEEN -1000000000 AND 1000000000) NOT VALID,
  ADD CONSTRAINT profiles_master_percent_range CHECK (master_percent BETWEEN 0 AND 100) NOT VALID;

-- ---------- bikes ----------
ALTER TABLE public.bikes
  ADD CONSTRAINT bikes_model_len CHECK (char_length(model) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT bikes_color_len CHECK (color IS NULL OR char_length(color) <= 100) NOT VALID,
  ADD CONSTRAINT bikes_serial_len CHECK (serial_number IS NULL OR char_length(serial_number) <= 100) NOT VALID,
  ADD CONSTRAINT bikes_frame_len CHECK (frame_number IS NULL OR char_length(frame_number) <= 100) NOT VALID,
  ADD CONSTRAINT bikes_motor_len CHECK (motor_number IS NULL OR char_length(motor_number) <= 100) NOT VALID,
  ADD CONSTRAINT bikes_iot_len CHECK (iot_module IS NULL OR char_length(iot_module) <= 100) NOT VALID,
  ADD CONSTRAINT bikes_repair_note_len CHECK (repair_note IS NULL OR char_length(repair_note) <= 2000) NOT VALID,
  ADD CONSTRAINT bikes_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000) NOT VALID,
  ADD CONSTRAINT bikes_prices_nonneg CHECK (price_week_1 >= 0 AND price_week_2 >= 0 AND price_month_1 >= 0) NOT VALID,
  ADD CONSTRAINT bikes_estimated_nonneg CHECK (estimated_value >= 0) NOT VALID,
  ADD CONSTRAINT bikes_battery_count_nonneg CHECK (battery_count >= 0 AND battery_count <= 100) NOT VALID;

-- ---------- products ----------
ALTER TABLE public.products
  ADD CONSTRAINT products_name_len CHECK (char_length(name) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT products_sku_len CHECK (sku IS NULL OR char_length(sku) <= 100) NOT VALID,
  ADD CONSTRAINT products_stock_nonneg CHECK (stock >= 0) NOT VALID,
  ADD CONSTRAINT products_cost_nonneg CHECK (cost >= 0) NOT VALID,
  ADD CONSTRAINT products_price_nonneg CHECK (price >= 0) NOT VALID;

-- ---------- product_sales ----------
ALTER TABLE public.product_sales
  ADD CONSTRAINT product_sales_qty_pos CHECK (quantity > 0 AND quantity <= 100000) NOT VALID,
  ADD CONSTRAINT product_sales_unit_price_nonneg CHECK (unit_price >= 0) NOT VALID,
  ADD CONSTRAINT product_sales_total_nonneg CHECK (total >= 0) NOT VALID;

-- ---------- repairs ----------
ALTER TABLE public.repairs
  ADD CONSTRAINT repairs_description_len CHECK (char_length(description) BETWEEN 1 AND 2000) NOT VALID,
  ADD CONSTRAINT repairs_bike_label_len CHECK (bike_label IS NULL OR char_length(bike_label) <= 300) NOT VALID,
  ADD CONSTRAINT repairs_master_note_len CHECK (master_note IS NULL OR char_length(master_note) <= 2000) NOT VALID,
  ADD CONSTRAINT repairs_customer_phone_len CHECK (customer_phone IS NULL OR char_length(customer_phone) <= 32) NOT VALID,
  ADD CONSTRAINT repairs_costs_nonneg CHECK (parts_cost >= 0 AND labor_cost >= 0 AND discount >= 0) NOT VALID,
  ADD CONSTRAINT repairs_parts_qty_nonneg CHECK (parts_qty >= 0 AND parts_qty <= 100000) NOT VALID,
  ADD CONSTRAINT repairs_payment_source_len CHECK (payment_source IS NULL OR char_length(payment_source) <= 100) NOT VALID;

-- ---------- repair_parts ----------
ALTER TABLE public.repair_parts
  ADD CONSTRAINT repair_parts_qty_pos CHECK (qty > 0 AND qty <= 100000) NOT VALID,
  ADD CONSTRAINT repair_parts_unit_cost_nonneg CHECK (unit_cost >= 0) NOT VALID,
  ADD CONSTRAINT repair_parts_unit_price_nonneg CHECK (unit_price >= 0) NOT VALID;

-- ---------- rentals ----------
ALTER TABLE public.rentals
  ADD CONSTRAINT rentals_contract_len CHECK (contract_number IS NULL OR char_length(contract_number) <= 100) NOT VALID,
  ADD CONSTRAINT rentals_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000) NOT VALID,
  ADD CONSTRAINT rentals_payment_source_len CHECK (payment_source IS NULL OR char_length(payment_source) <= 100) NOT VALID,
  ADD CONSTRAINT rentals_amounts_nonneg CHECK (amount_paid >= 0 AND deposit >= 0 AND deposit_returned >= 0 AND damage_charge >= 0) NOT VALID;

-- ---------- bookings ----------
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_total_nonneg CHECK (total >= 0) NOT VALID;

-- ---------- batteries ----------
ALTER TABLE public.batteries
  ADD CONSTRAINT batteries_type_len CHECK (char_length(type) BETWEEN 1 AND 100) NOT VALID,
  ADD CONSTRAINT batteries_number_len CHECK (char_length(number) BETWEEN 1 AND 100) NOT VALID,
  ADD CONSTRAINT batteries_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000) NOT VALID,
  ADD CONSTRAINT batteries_status_len CHECK (char_length(status) <= 32) NOT VALID;

-- ---------- battery_types ----------
ALTER TABLE public.battery_types
  ADD CONSTRAINT battery_types_name_len CHECK (char_length(name) BETWEEN 1 AND 100) NOT VALID;

-- ---------- cities ----------
ALTER TABLE public.cities
  ADD CONSTRAINT cities_name_len CHECK (char_length(name) BETWEEN 1 AND 100) NOT VALID;

-- ---------- locations ----------
ALTER TABLE public.locations
  ADD CONSTRAINT locations_name_len CHECK (char_length(name) BETWEEN 1 AND 200) NOT VALID,
  ADD CONSTRAINT locations_address_len CHECK (address IS NULL OR char_length(address) <= 500) NOT VALID;

-- =====================================================================
-- Harden handle_new_user trigger: normalize / cap full_name from metadata
-- (signup payload is fully attacker-controlled).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  raw_name text;
  safe_name text;
BEGIN
  raw_name := NEW.raw_user_meta_data->>'full_name';
  -- Trim, collapse whitespace, hard-cap at 200 chars. Defends against
  -- pathological signup metadata regardless of what the frontend sent.
  safe_name := NULLIF(btrim(regexp_replace(COALESCE(raw_name, ''), '\s+', ' ', 'g')), '');
  IF safe_name IS NOT NULL AND char_length(safe_name) > 200 THEN
    safe_name := substring(safe_name FROM 1 FOR 200);
  END IF;

  INSERT INTO public.profiles (id, full_name) VALUES (NEW.id, safe_name);

  IF NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'owner');
  END IF;
  RETURN NEW;
END;
$function$;
