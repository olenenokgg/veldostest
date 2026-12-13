CREATE OR REPLACE FUNCTION public.swap_rental_bike(_rental_id uuid, _new_bike_id uuid)
RETURNS TABLE(from_bike_id uuid, to_bike_id uuid, swapped_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _privileged boolean;
  _rental public.rentals%ROWTYPE;
  _old public.bikes%ROWTYPE;
  _new public.bikes%ROWTYPE;
BEGIN
  IF _uid IS NULL OR NOT (
    public.has_role(_uid, 'owner'::public.app_role)
    OR public.has_role(_uid, 'manager'::public.app_role)
    OR public.is_boss(_uid)
  ) THEN
    RAISE EXCEPTION 'Замена велосипеда доступна только владельцу, боссу CRM и менеджеру' USING ERRCODE = '42501';
  END IF;
  _privileged := public.has_role(_uid, 'owner'::public.app_role) OR public.is_boss(_uid);

  SELECT * INTO _rental FROM public.rentals WHERE id = _rental_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Аренда не найдена';
  END IF;
  IF _rental.status NOT IN ('active', 'pending', 'overdue') THEN
    RAISE EXCEPTION 'Заменить велосипед можно только в действующей аренде';
  END IF;
  IF _rental.bike_id = _new_bike_id THEN
    RAISE EXCEPTION 'Этот велосипед уже выдан по данному договору';
  END IF;

  -- Lock both bikes in a stable order so two simultaneous swaps cannot deadlock.
  PERFORM 1 FROM public.bikes WHERE id IN (_rental.bike_id, _new_bike_id) ORDER BY id FOR UPDATE;
  SELECT * INTO _old FROM public.bikes WHERE id = _rental.bike_id;
  SELECT * INTO _new FROM public.bikes WHERE id = _new_bike_id;
  IF _new.id IS NULL OR _new.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Велосипед для замены не найден';
  END IF;
  IF _new.location_id IS DISTINCT FROM _old.location_id THEN
    RAISE EXCEPTION 'Велосипед для замены должен быть на той же точке проката';
  END IF;
  IF NOT _privileged
     AND EXISTS (SELECT 1 FROM public.user_locations ul WHERE ul.user_id = _uid)
     AND (_new.location_id IS NULL OR NOT public.user_has_location(_uid, _new.location_id)) THEN
    RAISE EXCEPTION 'Нет доступа к этой точке проката' USING ERRCODE = '42501';
  END IF;
  IF _new.status <> 'available'::public.bike_status THEN
    RAISE EXCEPTION 'Велосипед № % сейчас недоступен — выберите другой', COALESCE(_new.serial_number, '—');
  END IF;
  IF EXISTS (SELECT 1 FROM public.rentals r WHERE r.bike_id = _new_bike_id AND r.status IN ('active', 'pending', 'overdue')) THEN
    RAISE EXCEPTION 'Велосипед № % уже числится в действующей аренде', COALESCE(_new.serial_number, '—');
  END IF;
  IF EXISTS (SELECT 1 FROM public.repairs p WHERE p.bike_id = _new_bike_id AND p.status = 'in_progress'::public.repair_status) THEN
    RAISE EXCEPTION 'Велосипед № % находится в ремонте', COALESCE(_new.serial_number, '—');
  END IF;

  UPDATE public.rentals SET bike_id = _new_bike_id WHERE id = _rental_id;
  UPDATE public.bikes SET status = 'rented'::public.bike_status WHERE id = _new_bike_id;
  -- A bike already sent to repair, or still held by another open contract, keeps its status.
  UPDATE public.bikes b SET status = 'available'::public.bike_status
   WHERE b.id = _old.id AND b.status = 'rented'::public.bike_status
     AND NOT EXISTS (SELECT 1 FROM public.rentals r WHERE r.bike_id = b.id AND r.status IN ('active', 'pending', 'overdue'));

  RETURN QUERY SELECT _old.id, _new_bike_id, now();
END;
$$;

REVOKE ALL ON FUNCTION public.swap_rental_bike(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.swap_rental_bike(uuid, uuid) TO authenticated, service_role;