ALTER TABLE public.rentals DROP CONSTRAINT IF EXISTS rentals_notes_len;

ALTER TABLE public.rentals
  ADD CONSTRAINT rentals_notes_len
  CHECK (notes IS NULL OR char_length(notes) <= 20000) NOT VALID;