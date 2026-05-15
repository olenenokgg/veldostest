DROP POLICY IF EXISTS "staff read rental-docs" ON storage.objects;
CREATE POLICY "staff read rental-docs"
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'rental-docs'
  AND public.is_staff(auth.uid())
);

DROP POLICY IF EXISTS "staff upload rental-docs" ON storage.objects;
CREATE POLICY "staff upload rental-docs"
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'rental-docs'
  AND public.is_staff(auth.uid())
  AND name ~ '^[A-Za-z0-9/_.,=-]+$'
);

DROP POLICY IF EXISTS "staff update rental-docs" ON storage.objects;
CREATE POLICY "staff update rental-docs"
ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'rental-docs'
  AND public.is_staff(auth.uid())
)
WITH CHECK (
  bucket_id = 'rental-docs'
  AND public.is_staff(auth.uid())
  AND name ~ '^[A-Za-z0-9/_.,=-]+$'
);

DROP POLICY IF EXISTS "staff delete rental-docs" ON storage.objects;
CREATE POLICY "staff delete rental-docs"
ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'rental-docs'
  AND public.is_staff(auth.uid())
);