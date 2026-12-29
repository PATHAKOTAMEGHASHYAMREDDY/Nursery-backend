-- Migration: Keep the vendor account in its own table. `profiles` has only customers.
-- The vendor keeps the same id, email and password.

CREATE TABLE IF NOT EXISTS vendor_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(255),
  phone VARCHAR(20),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 1. Copy the vendor account
INSERT INTO vendor_profile (id, email, full_name, phone, password_hash, created_at, updated_at)
SELECT id, email, full_name, phone, password_hash, created_at, updated_at
FROM profiles
WHERE role = 'vendor'
ON CONFLICT DO NOTHING;

-- 2. Remove the links from vendor columns to `profiles`.
--    changed_by and created_by can be a customer or the vendor, so they get no new link.
DO $$
DECLARE
  link record;
BEGIN
  FOR link IN
    SELECT DISTINCT c.conrelid::regclass AS table_name, c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.profiles'::regclass
      AND (c.conrelid, a.attname) IN (
        ('public.products'::regclass, 'vendor_id'),
        ('public.vendor_notifications'::regclass, 'vendor_id'),
        ('public.order_status_history'::regclass, 'changed_by'),
        ('public.stock_movements'::regclass, 'created_by')
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', link.table_name, link.conname);
  END LOOP;
END $$;

-- 3. Link the vendor columns to the new table
UPDATE products SET vendor_id = NULL
WHERE vendor_id IS NOT NULL AND vendor_id NOT IN (SELECT id FROM vendor_profile);
DELETE FROM vendor_notifications WHERE vendor_id NOT IN (SELECT id FROM vendor_profile);

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_vendor_profile_fkey;
ALTER TABLE products ADD CONSTRAINT products_vendor_profile_fkey
  FOREIGN KEY (vendor_id) REFERENCES vendor_profile(id) ON DELETE SET NULL;
ALTER TABLE vendor_notifications DROP CONSTRAINT IF EXISTS vendor_notifications_vendor_profile_fkey;
ALTER TABLE vendor_notifications ADD CONSTRAINT vendor_notifications_vendor_profile_fkey
  FOREIGN KEY (vendor_id) REFERENCES vendor_profile(id) ON DELETE CASCADE;

-- 4. Take the vendor out of `profiles`, and allow only customers there from now on
DELETE FROM profiles p
WHERE p.role = 'vendor' AND EXISTS (SELECT 1 FROM vendor_profile v WHERE v.id = p.id);

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_customers_only;
ALTER TABLE profiles ADD CONSTRAINT profiles_customers_only CHECK (role = 'customer');
