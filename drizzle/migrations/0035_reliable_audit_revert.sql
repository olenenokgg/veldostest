CREATE OR REPLACE FUNCTION public.log_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rec_id uuid;
  rec_data jsonb;
  row_json jsonb;
  loc uuid;
  v_actor uuid;
  v_revert text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_json := to_jsonb(OLD);
    rec_data := jsonb_build_object('old', row_json);
    rec_id := (OLD).id;
  ELSIF TG_OP = 'INSERT' THEN
    row_json := to_jsonb(NEW);
    rec_data := jsonb_build_object('new', row_json);
    rec_id := (NEW).id;
  ELSE
    row_json := to_jsonb(NEW);
    rec_data := jsonb_build_object('old', to_jsonb(OLD), 'new', row_json);
    rec_id := (NEW).id;
  END IF;

  BEGIN
    IF row_json ? 'location_id' AND row_json->>'location_id' IS NOT NULL THEN
      loc := (row_json->>'location_id')::uuid;
    ELSIF row_json ? 'bike_id' AND row_json->>'bike_id' IS NOT NULL THEN
      SELECT b.location_id INTO loc FROM public.bikes b WHERE b.id = (row_json->>'bike_id')::uuid;
    ELSIF row_json ? 'product_id' AND row_json->>'product_id' IS NOT NULL THEN
      SELECT p.location_id INTO loc FROM public.products p WHERE p.id = (row_json->>'product_id')::uuid;
    END IF;
  EXCEPTION WHEN others THEN
    loc := NULL;
  END;

  -- Changes made by a journal revert carry the person who reverted and the reverted entry.
  v_actor := auth.uid();
  v_revert := NULLIF(current_setting('app.audit_revert_of', true), '');
  IF v_revert IS NOT NULL THEN
    rec_data := rec_data || jsonb_build_object('revert_of', v_revert);
    IF v_actor IS NULL THEN
      BEGIN
        v_actor := NULLIF(current_setting('app.audit_actor', true), '')::uuid;
      EXCEPTION WHEN others THEN
        v_actor := NULL;
      END;
    END IF;
  END IF;

  INSERT INTO public.audit_logs(user_id, action, entity, entity_id, details, location_id)
  VALUES (v_actor, TG_OP, TG_TABLE_NAME, rec_id, rec_data, loc);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revert_audit_as(p_log_id uuid, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_log public.audit_logs; v_old jsonb; v_cols text; v_select text; v_n int;
  v_cur_status text; v_other text; v_reopen boolean := false;
  allowed text[] := ARRAY['bikes','bookings','rentals','repairs','products','customers','batteries','battery_types',
    'product_sales','product_writeoffs','user_roles','expenses','sale_bikes','sale_bike_sales','rental_extensions'];
BEGIN
  IF p_actor IS NULL OR NOT (public.has_role(p_actor, 'owner'::app_role) OR public.is_boss(p_actor)) THEN
    RAISE EXCEPTION 'Нет прав на отмену действий';
  END IF;
  SELECT * INTO v_log FROM public.audit_logs WHERE id = p_log_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Запись журнала не найдена'; END IF;
  IF NOT (v_log.entity = ANY(allowed)) THEN
    RAISE EXCEPTION 'Отмена для объекта % не поддерживается', v_log.entity;
  END IF;
  IF v_log.details ? 'revert_of' THEN
    RAISE EXCEPTION 'Эта запись сама является отменой. Чтобы вернуть как было, выполните действие заново в нужном разделе.';
  END IF;
  IF v_log.details ? 'old' THEN v_old := v_log.details -> 'old';
  ELSIF v_log.action = 'DELETE' THEN v_old := v_log.details; END IF;

  -- Reopening a returned rental: the bike must not be held by another open contract.
  IF v_log.entity = 'rentals' AND v_log.action = 'UPDATE' AND v_old IS NOT NULL
     AND v_old->>'status' IN ('active','pending','overdue') THEN
    SELECT status::text INTO v_cur_status FROM public.rentals WHERE id = v_log.entity_id FOR UPDATE;
    IF v_cur_status = 'returned' THEN
      SELECT COALESCE(r.contract_number, '—') INTO v_other FROM public.rentals r
       WHERE r.bike_id = (v_old->>'bike_id')::uuid AND r.id <> v_log.entity_id
         AND r.status IN ('active','pending','overdue')
       LIMIT 1;
      IF FOUND THEN
        RAISE EXCEPTION 'Нельзя отменить возврат: этот велосипед уже выдан по договору № %. Сначала закройте тот договор или замените в нём велосипед.', v_other;
      END IF;
      v_reopen := true;
    END IF;
  END IF;

  PERFORM set_config('app.audit_actor', p_actor::text, true);
  PERFORM set_config('app.audit_revert_of', p_log_id::text, true);

  BEGIN
    IF v_log.action = 'INSERT' THEN
      IF v_log.entity = 'rentals' THEN
        DELETE FROM public.rental_extensions WHERE rental_id = v_log.entity_id;
        DELETE FROM public.bike_swaps WHERE rental_id = v_log.entity_id;
      ELSIF v_log.entity = 'repairs' THEN
        DELETE FROM public.repair_parts WHERE repair_id = v_log.entity_id;
      END IF;
      EXECUTE format('DELETE FROM public.%I WHERE id = $1', v_log.entity) USING v_log.entity_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n = 0 THEN RAISE EXCEPTION 'Запись уже удалена — отменять нечего'; END IF;
    ELSIF v_log.action = 'DELETE' THEN
      IF v_old IS NULL THEN RAISE EXCEPTION 'Снимок старых данных отсутствует — восстановление невозможно'; END IF;
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT (id) DO NOTHING',
        v_log.entity, v_log.entity) USING v_old;
    ELSIF v_log.action = 'UPDATE' THEN
      IF v_old IS NULL THEN RAISE EXCEPTION 'Для этой записи не сохранены старые значения — откат невозможен'; END IF;
      SELECT string_agg(quote_ident(key), ','), string_agg('r.' || quote_ident(key), ',')
        INTO v_cols, v_select
        FROM jsonb_object_keys(v_old) AS t(key)
        JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=v_log.entity AND c.column_name=t.key
        WHERE t.key <> 'id' AND c.is_generated = 'NEVER';
      EXECUTE format('UPDATE public.%I AS x SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1) AS r) WHERE x.id = $2',
        v_log.entity, v_cols, v_select, v_log.entity) USING v_old, v_log.entity_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n = 0 THEN RAISE EXCEPTION 'Запись уже удалена — сначала отмените её удаление'; END IF;
      IF v_reopen THEN
        -- The battery trigger only marks newly added batteries, so restore the reopened rental's own.
        UPDATE public.batteries SET status = 'rented'
         WHERE status = 'available'
           AND id IN (SELECT (jsonb_array_elements_text(COALESCE(v_old->'battery_ids', '[]'::jsonb)))::uuid);
      END IF;
    END IF;
  EXCEPTION
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: к этой записи уже привязаны другие данные (аренды, ремонты, продажи). Сначала отмените их.';
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: такая запись уже существует (совпадает номер или ключ).';
    WHEN check_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: старые значения не проходят текущие правила (%).', SQLERRM;
  END;

  PERFORM set_config('app.audit_actor', '', true);
  PERFORM set_config('app.audit_revert_of', '', true);
END; $function$;

-- One implementation: the signed-in variant delegates to the same rules.
CREATE OR REPLACE FUNCTION public.revert_audit(p_log_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.revert_audit_as(p_log_id, auth.uid());
END; $function$;