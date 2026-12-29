-- Create test users for development
-- Password for all test users: test123456

-- Check if test users exist and insert if not
INSERT INTO profiles (email, full_name, phone, password_hash, role)
SELECT 
  'customer@nursery.com',
  'Test Customer',
  '9876543210',
  '$2a$10$YourHashHere.WillBeReplacedByScript',
  'customer'
WHERE NOT EXISTS (
  SELECT 1 FROM profiles WHERE email = 'customer@nursery.com'
);

INSERT INTO profiles (email, full_name, phone, password_hash, role)
SELECT 
  'vendor@nursery.com',
  'Test Vendor',
  '9876543211',
  '$2a$10$YourHashHere.WillBeReplacedByScript',
  'vendor'
WHERE NOT EXISTS (
  SELECT 1 FROM profiles WHERE email = 'vendor@nursery.com'
);

INSERT INTO profiles (email, full_name, phone, password_hash, role)
SELECT 
  'admin@nursery.com',
  'Test Admin',
  '9876543212',
  '$2a$10$YourHashHere.WillBeReplacedByScript',
  'admin'
WHERE NOT EXISTS (
  SELECT 1 FROM profiles WHERE email = 'admin@nursery.com'
);

COMMENT ON TABLE profiles IS 'Test users created with password: test123456';
