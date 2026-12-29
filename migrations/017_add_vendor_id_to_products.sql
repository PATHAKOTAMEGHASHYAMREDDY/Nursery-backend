-- Migration: Add vendor_id to products table
-- Description: Add vendor_id column to products to support vendor notifications
-- Date: 2024-12-07

-- Add vendor_id column to products table
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_products_vendor_id ON products(vendor_id);

-- Update existing products to assign them to the first vendor
-- (In production, you should assign products properly based on your business logic)
UPDATE products 
SET vendor_id = (SELECT id FROM profiles WHERE role = 'vendor' LIMIT 1)
WHERE vendor_id IS NULL;

-- Optional: Make vendor_id required for new products (uncomment if needed)
-- ALTER TABLE products ALTER COLUMN vendor_id SET NOT NULL;
