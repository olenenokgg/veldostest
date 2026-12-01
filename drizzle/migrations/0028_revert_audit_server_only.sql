CREATE OR REPLACE FUNCTION public.revert_audit_as(p_log_id uuid, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_log public.audit_logs; v_old jsonb; v_cols text; v_select text; v_n int;
  allowed text[] := ARRAY['bikes','bookings','rentals','repairs','products','customers','batteries','battery_types',
    'product_sales','product_writeoffs','user_roles','expenses','sale_bikes','sale_bike_sales','rental_extensions'];
BEGIN
  IF NOT (public.has_role(p_actor, 'owner'::app_role) OR public.is_boss(p_actor)) THEN
    RAISE EXCEPTION 'Нет прав на отмену действий';
  END IF;
  SELECT * INTO v_log FROM public.audit_logs WHERE id = p_log_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Запись журнала не найдена'; END IF;
  IF NOT (v_log.entity = ANY(allowed)) THEN
    RAISE EXCEPTION 'Отмена для объекта % не поддерживается', v_log.entity;
  END IF;
  IF v_log.details ? 'old' THEN v_old := v_log.details -> 'old';
  ELSIF v_log.action = 'DELETE' THEN v_old := v_log.details; END IF;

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
    END IF;
  EXCEPTION
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: к этой записи уже привязаны другие данные (аренды, ремонты, продажи). Сначала отмените их.';
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: такая запись уже существует (совпадает номер или ключ).';
    WHEN check_violation THEN
      RAISE EXCEPTION 'Нельзя отменить: старые значения не проходят текущие правила (%).', SQLERRM;
  END;
END; $function$;
REVOKE EXECUTE ON FUNCTION public.revert_audit_as(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revert_audit_as(uuid, uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.revert_audit(uuid) FROM PUBLIC, anon, authenticated;