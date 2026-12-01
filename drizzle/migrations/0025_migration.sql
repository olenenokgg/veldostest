CREATE OR REPLACE FUNCTION public.get_location_masters(_location_id uuid)
RETURNS TABLE(id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT DISTINCT p.id, p.full_name
  FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'repair_master'
  JOIN public.user_locations ul ON ul.user_id = p.id AND ul.location_id = _location_id
  WHERE public.is_staff(auth.uid())
  ORDER BY p.full_name;
$$;
REVOKE EXECUTE ON FUNCTION public.get_location_masters(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_location_masters(uuid) TO authenticated;