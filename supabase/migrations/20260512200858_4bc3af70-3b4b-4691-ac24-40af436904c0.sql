
ALTER TABLE public.bikes ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url text;

INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "public read product-images" ON storage.objects;
CREATE POLICY "public read product-images" ON storage.objects FOR SELECT
USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "staff upload product-images" ON storage.objects;
CREATE POLICY "staff upload product-images" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images' AND
  (public.has_role(auth.uid(), 'owner') OR public.has_role(auth.uid(), 'manager'))
);

DROP POLICY IF EXISTS "staff update product-images" ON storage.objects;
CREATE POLICY "staff update product-images" ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images' AND
  (public.has_role(auth.uid(), 'owner') OR public.has_role(auth.uid(), 'manager'))
);

DROP POLICY IF EXISTS "staff delete product-images" ON storage.objects;
CREATE POLICY "staff delete product-images" ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images' AND
  (public.has_role(auth.uid(), 'owner') OR public.has_role(auth.uid(), 'manager'))
);
