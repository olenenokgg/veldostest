CREATE OR REPLACE FUNCTION public.get_schedule_staff(_location_id uuid)
 RETURNS TABLE (id uuid, full_name text, role_label text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path = public
AS $$
 SELECT p.id,
        coalesce(nullif(p.full_name, ''), 'Сотрудник'),
        string_agg(DISTINCT r.role::text, ', ' ORDER BY r.role::text)
 FROM public.profiles p
 JOIN public.user_locations ul ON ul.user_id = p.id
 JOIN public.user_roles r ON r.user_id = p.id
 WHERE ul.location_id = _location_id
   AND public.is_staff(auth.uid())
   AND public.user_has_location(auth.uid(), _location_id)
   AND NOT EXISTS (
     SELECT 1 FROM public.user_roles owner_role
     WHERE owner_role.user_id = p.id AND owner_role.role = 'owner'
   )
 GROUP BY p.id, p.full_name
 ORDER BY p.full_name;
$$;

REVOKE ALL ON FUNCTION public.get_schedule_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_schedule_staff(uuid) TO authenticated, service_role;