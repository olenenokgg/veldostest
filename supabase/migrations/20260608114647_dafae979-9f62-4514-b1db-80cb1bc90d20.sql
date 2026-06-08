-- Clear all test transactional data while keeping catalogs and users.
TRUNCATE TABLE
  public.repair_parts,
  public.repairs,
  public.product_sales,
  public.rentals,
  public.bookings,
  public.customers,
  public.audit_logs
RESTART IDENTITY CASCADE;

-- Release any bikes/batteries that were locked by deleted rentals.
UPDATE public.bikes SET status = 'available', repair_note = NULL
  WHERE status IN ('rented', 'maintenance');
UPDATE public.batteries SET status = 'available'
  WHERE status = 'rented';

-- Reset balances on profiles since balance is part of test fixtures.
UPDATE public.profiles SET balance = 0 WHERE balance IS DISTINCT FROM 0;
