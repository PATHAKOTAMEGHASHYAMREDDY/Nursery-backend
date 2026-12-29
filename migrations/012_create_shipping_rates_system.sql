-- Migration: Create shipping rates system based on state and pincode
-- Description: Shipping rates for customers during checkout
-- Date: 2026-12-03

-- Create shipping_zones table
CREATE TABLE IF NOT EXISTS shipping_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_name VARCHAR(100) NOT NULL,
  zone_type VARCHAR(50) NOT NULL, -- 'state', 'region', 'pincode_range'
  description TEXT,
  shipping_rate DECIMAL(10, 2) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create shipping_zone_pincodes table for pincode-based rates
CREATE TABLE IF NOT EXISTS shipping_zone_pincodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES shipping_zones(id) ON DELETE CASCADE,
  pincode_start VARCHAR(10) NOT NULL,
  pincode_end VARCHAR(10) NOT NULL,
  state_code VARCHAR(10),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_shipping_zones_zone_type ON shipping_zones(zone_type);
CREATE INDEX IF NOT EXISTS idx_shipping_zone_pincodes_zone_id ON shipping_zone_pincodes(zone_id);
CREATE INDEX IF NOT EXISTS idx_shipping_zone_pincodes_state ON shipping_zone_pincodes(state_code);

-- Insert Tamil Nadu (120 rupees)
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Tamil Nadu', 'state', 'Shipping rate for Tamil Nadu', 120.00);

-- Get Tamil Nadu zone ID for pincode mapping
DO $$
DECLARE
  tn_zone_id UUID;
BEGIN
  SELECT id INTO tn_zone_id FROM shipping_zones WHERE zone_name = 'Tamil Nadu' AND zone_type = 'state';
  
  -- Tamil Nadu pincodes (600000-643253)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (tn_zone_id, '600001', '643999', 'TN');
END $$;

-- Insert Other South Indian States (200 rupees each)

-- Kerala
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Kerala', 'state', 'Shipping rate for Kerala', 200.00);

DO $$
DECLARE
  kl_zone_id UUID;
BEGIN
  SELECT id INTO kl_zone_id FROM shipping_zones WHERE zone_name = 'Kerala' AND zone_type = 'state';
  
  -- Kerala pincodes (670001-695615)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (kl_zone_id, '670001', '695999', 'KL');
END $$;

-- Karnataka
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Karnataka', 'state', 'Shipping rate for Karnataka', 200.00);

DO $$
DECLARE
  ka_zone_id UUID;
BEGIN
  SELECT id INTO ka_zone_id FROM shipping_zones WHERE zone_name = 'Karnataka' AND zone_type = 'state';
  
  -- Karnataka pincodes (560001-591346)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (ka_zone_id, '560001', '591999', 'KA');
END $$;

-- Andhra Pradesh
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Andhra Pradesh', 'state', 'Shipping rate for Andhra Pradesh', 200.00);

DO $$
DECLARE
  ap_zone_id UUID;
BEGIN
  SELECT id INTO ap_zone_id FROM shipping_zones WHERE zone_name = 'Andhra Pradesh' AND zone_type = 'state';
  
  -- Andhra Pradesh pincodes (500001-535594)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (ap_zone_id, '500001', '535999', 'AP');
END $$;

-- Telangana
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Telangana', 'state', 'Shipping rate for Telangana', 200.00);

DO $$
DECLARE
  tg_zone_id UUID;
BEGIN
  SELECT id INTO tg_zone_id FROM shipping_zones WHERE zone_name = 'Telangana' AND zone_type = 'state';
  
  -- Telangana pincodes (500001-509412)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (tg_zone_id, '500001', '509999', 'TG');
END $$;

-- Puducherry
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Puducherry', 'state', 'Shipping rate for Puducherry', 200.00);

DO $$
DECLARE
  py_zone_id UUID;
BEGIN
  SELECT id INTO py_zone_id FROM shipping_zones WHERE zone_name = 'Puducherry' AND zone_type = 'state';
  
  -- Puducherry pincodes (605001-609609)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (py_zone_id, '605001', '609999', 'PY');
END $$;

-- Lakshadweep
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Lakshadweep', 'state', 'Shipping rate for Lakshadweep', 200.00);

DO $$
DECLARE
  ld_zone_id UUID;
BEGIN
  SELECT id INTO ld_zone_id FROM shipping_zones WHERE zone_name = 'Lakshadweep' AND zone_type = 'state';
  
  -- Lakshadweep pincodes (682551-682559)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (ld_zone_id, '682551', '682559', 'LD');
END $$;

-- Andaman and Nicobar Islands
INSERT INTO shipping_zones (zone_name, zone_type, description, shipping_rate)
VALUES ('Andaman and Nicobar Islands', 'state', 'Shipping rate for Andaman and Nicobar', 200.00);

DO $$
DECLARE
  an_zone_id UUID;
BEGIN
  SELECT id INTO an_zone_id FROM shipping_zones WHERE zone_name = 'Andaman and Nicobar Islands' AND zone_type = 'state';
  
  -- Andaman pincodes (744101-744304)
  INSERT INTO shipping_zone_pincodes (zone_id, pincode_start, pincode_end, state_code)
  VALUES 
    (an_zone_id, '744101', '744999', 'AN');
END $$;

-- Function to get shipping rate based on state and pincode
CREATE OR REPLACE FUNCTION get_shipping_rate(
  p_state_name VARCHAR,
  p_pincode VARCHAR
)
RETURNS TABLE (
  shipping_rate DECIMAL,
  zone_name VARCHAR,
  message TEXT
) AS $$
BEGIN
  -- Try to find exact state match first
  RETURN QUERY
  SELECT 
    sz.shipping_rate,
    sz.zone_name,
    'Shipping available' as message
  FROM shipping_zones sz
  WHERE LOWER(sz.zone_name) = LOWER(p_state_name)
    AND sz.zone_type = 'state'
  LIMIT 1;
  
  -- If no results, check pincode range
  IF NOT FOUND THEN
    RETURN QUERY
    SELECT 
      sz.shipping_rate,
      sz.zone_name,
      'Shipping available' as message
    FROM shipping_zones sz
    JOIN shipping_zone_pincodes szp ON sz.id = szp.zone_id
    WHERE p_pincode >= szp.pincode_start 
      AND p_pincode <= szp.pincode_end
    LIMIT 1;
  END IF;
  
  -- If still no results, return not available
  IF NOT FOUND THEN
    RETURN QUERY
    SELECT 
      0::DECIMAL as shipping_rate,
      'Not Available'::VARCHAR as zone_name,
      'Shipping not available for this location'::TEXT as message;
  END IF;
END;
$$ LANGUAGE plpgsql;
