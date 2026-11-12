
DO $do$ BEGIN
  EXECUTE replace(replace(pg_get_functiondef('public.revert_audit'::regproc),
    'OR public.is_boss(auth.uid()))',
    'OR public.is_boss(auth.uid()) OR public.has_role(auth.uid(), ''manager''::app_role))'),
    'IF NOT FOUND THEN RAISE EXCEPTION ''Запись журнала не найдена''; END IF;',
    'IF NOT FOUND THEN RAISE EXCEPTION ''Запись журнала не найдена''; END IF;
  IF NOT (public.has_role(auth.uid(), ''owner''::app_role) OR public.is_boss(auth.uid()))
     AND v_log.location_id IS NOT NULL AND NOT public.user_has_location(auth.uid(), v_log.location_id) THEN
    RAISE EXCEPTION ''Нет доступа к действиям другой точки'';
  END IF;');
END $do$;
