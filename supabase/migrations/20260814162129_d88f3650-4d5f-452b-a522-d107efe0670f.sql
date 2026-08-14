DELETE FROM public.products p
WHERE p.location_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.product_sales s WHERE s.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.product_receipts r WHERE r.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.product_writeoffs w WHERE w.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.repair_parts rp WHERE rp.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.repairs re WHERE re.product_id = p.id);