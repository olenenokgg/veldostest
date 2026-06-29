CREATE OR REPLACE FUNCTION public.log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  rec_id uuid;
  rec_data jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    rec_data := jsonb_build_object('old', to_jsonb(OLD));
    rec_id := (OLD).id;
  ELSIF TG_OP = 'INSERT' THEN
    rec_data := jsonb_build_object('new', to_jsonb(NEW));
    rec_id := (NEW).id;
  ELSE
    rec_data := jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW));
    rec_id := (NEW).id;
  END IF;

  INSERT INTO public.audit_logs(user_id, action, entity, entity_id, details)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME, rec_id, rec_data);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revert_audit(p_log_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_log public.audit_logs;
  v_old jsonb;
  v_cols text;
  v_select text;
  allowed text[] := ARRAY[
    'bikes','bookings','rentals','repairs','products','customers',
    'batteries','battery_types','product_sales','product_writeoffs','user_roles'
  ];
BEGIN
  IF NOT public.has_role(auth.uid(), 'owner'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT * INTO v_log FROM public.audit_logs WHERE id = p_log_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Log entry not found';
  END IF;

  IF NOT (v_log.entity = ANY(allowed)) THEN
    RAISE EXCEPTION 'Откат для объекта % не поддерживается', v_log.entity;
  END IF;

  IF v_log.details ? 'old' THEN
    v_old := v_log.details -> 'old';
  ELSIF v_log.action = 'DELETE' THEN
    v_old := v_log.details;
  END IF;

  IF v_log.action = 'INSERT' THEN
    EXECUTE format('DELETE FROM public.%I WHERE id = $1', v_log.entity)
      USING v_log.entity_id;

  ELSIF v_log.action = 'DELETE' THEN
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'Снимок старых данных отсутствует — восстановление невозможно';
    END IF;
    EXECUTE format(
      'INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1)',
      v_log.entity, v_log.entity
    ) USING v_old;

  ELSIF v_log.action = 'UPDATE' THEN
    IF v_old IS NULL THEN
      RAISE EXCEPTION 'Для этой записи не сохранены старые значения — откат невозможен';
    END IF;
    SELECT string_agg(quote_ident(key), ','),
           string_agg('r.' || quote_ident(key), ',')
      INTO v_cols, v_select
      FROM jsonb_object_keys(v_old) AS t(key)
      WHERE t.key <> 'id';
    EXECUTE format(
      'UPDATE public.%I AS x SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1) AS r) WHERE x.id = $2',
      v_log.entity, v_cols, v_select, v_log.entity
    ) USING v_old, v_log.entity_id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.revert_audit(uuid) TO authenticated;