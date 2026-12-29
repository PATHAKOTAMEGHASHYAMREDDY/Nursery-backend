-- Migration: Add the tables and columns the backend uses but no earlier file created
-- Safe to run more than once. It does not delete any orders, products or customers.

-- 1. States for the address form -----------------------------------------------
CREATE TABLE IF NOT EXISTS states (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  code VARCHAR(10),
  is_active BOOLEAN DEFAULT TRUE
);

INSERT INTO states (name, code)
SELECT v.name, v.code
FROM (VALUES
  ('Andhra Pradesh', 'AP'), ('Arunachal Pradesh', 'AR'), ('Assam', 'AS'), ('Bihar', 'BR'),
  ('Chhattisgarh', 'CG'), ('Goa', 'GA'), ('Gujarat', 'GJ'), ('Haryana', 'HR'),
  ('Himachal Pradesh', 'HP'), ('Jharkhand', 'JH'), ('Karnataka', 'KA'), ('Kerala', 'KL'),
  ('Madhya Pradesh', 'MP'), ('Maharashtra', 'MH'), ('Manipur', 'MN'), ('Meghalaya', 'ML'),
  ('Mizoram', 'MZ'), ('Nagaland', 'NL'), ('Odisha', 'OD'), ('Punjab', 'PB'),
  ('Rajasthan', 'RJ'), ('Sikkim', 'SK'), ('Tamil Nadu', 'TN'), ('Telangana', 'TG'),
  ('Tripura', 'TR'), ('Uttar Pradesh', 'UP'), ('Uttarakhand', 'UK'), ('West Bengal', 'WB'),
  ('Andaman and Nicobar Islands', 'AN'), ('Chandigarh', 'CH'),
  ('Dadra and Nagar Haveli and Daman and Diu', 'DH'), ('Delhi', 'DL'),
  ('Jammu and Kashmir', 'JK'), ('Ladakh', 'LA'), ('Lakshadweep', 'LD'), ('Puducherry', 'PY')
) AS v(name, code)
WHERE NOT EXISTS (SELECT 1 FROM states);

-- 2. Coupon usage: one use per customer ------------------------------------------
CREATE TABLE IF NOT EXISTS coupon_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  coupon_id UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  discount_amount DECIMAL(10,2) DEFAULT 0,
  used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (user_id, coupon_id)
);
CREATE INDEX IF NOT EXISTS idx_coupon_usage_order ON coupon_usage(order_id);

-- 3. Refund details on orders ----------------------------------------------------
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS refund_status VARCHAR(50),
  ADD COLUMN IF NOT EXISTS refund_amount DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refund_notes TEXT,
  ADD COLUMN IF NOT EXISTS refund_initiated_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS refund_completed_at TIMESTAMP WITH TIME ZONE;

-- 4. Contact form messages -------------------------------------------------------
CREATE TABLE IF NOT EXISTS contact_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  subject VARCHAR(255),
  message TEXT NOT NULL,
  is_resolved BOOLEAN DEFAULT FALSE,
  resolved_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages(created_at DESC);

-- 5. Stock change history --------------------------------------------------------
CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  movement_type VARCHAR(50) NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'return', 'adjustment', 'damage')),
  quantity INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  reference_id UUID,
  notes TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at DESC);

-- 6. Short-lived login data, so OTPs are kept when the server restarts -----------
CREATE TABLE IF NOT EXISTS auth_temp_data (
  key TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_temp_data_expires ON auth_temp_data(expires_at);

-- 7. Columns that some databases may not have ------------------------------------
ALTER TABLE products ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS subtitle TEXT;

-- 8. The backend sends these notifications. Old database triggers would send
--    every notification a second time.
DROP TRIGGER IF EXISTS trigger_new_order_notification ON orders;
DROP TRIGGER IF EXISTS trigger_new_review_notification ON reviews;
DROP TRIGGER IF EXISTS trigger_new_customer_notification ON profiles;
DROP TRIGGER IF EXISTS trigger_low_stock_notification ON products;

-- 9. Coupons saved with only a date stopped at the start of their last day.
--    Move them to the end of that day in India.
UPDATE coupons
SET valid_to = ((valid_to AT TIME ZONE 'UTC')::date + TIME '23:59:59') AT TIME ZONE 'Asia/Kolkata'
WHERE (valid_to AT TIME ZONE 'UTC')::time = TIME '00:00:00';
