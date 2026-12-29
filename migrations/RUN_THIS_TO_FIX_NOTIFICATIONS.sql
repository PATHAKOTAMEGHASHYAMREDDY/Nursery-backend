-- ========================================
-- COMPLETE NOTIFICATION SYSTEM FIX
-- Run this entire script to fix notifications
-- ========================================

-- Step 1: Add vendor_id to products table if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'products' AND column_name = 'vendor_id'
    ) THEN
        ALTER TABLE products ADD COLUMN vendor_id UUID REFERENCES profiles(id) ON DELETE SET NULL;
        CREATE INDEX idx_products_vendor_id ON products(vendor_id);
        RAISE NOTICE '✅ Added vendor_id column to products table';
    ELSE
        RAISE NOTICE '✅ vendor_id column already exists';
    END IF;
END $$;

-- Step 2: Assign existing products to a vendor (or the first vendor)
-- You can modify this logic based on your needs
UPDATE products 
SET vendor_id = (SELECT id FROM profiles WHERE role = 'vendor' LIMIT 1)
WHERE vendor_id IS NULL;

-- Check how many products were updated
DO $$
DECLARE
    updated_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO updated_count FROM products WHERE vendor_id IS NOT NULL;
    RAISE NOTICE '✅ % products now have vendor_id assigned', updated_count;
END $$;

-- Step 3: Create vendor_notifications table if it doesn't exist
CREATE TABLE IF NOT EXISTS vendor_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL, -- 'low_stock', 'out_of_stock', 'new_order', 'new_review', 'new_customer'
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  link VARCHAR(500), -- Optional link to relevant page
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_vendor_id ON vendor_notifications(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_is_read ON vendor_notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_created_at ON vendor_notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_type ON vendor_notifications(type);

RAISE NOTICE '✅ vendor_notifications table created with indexes';

-- Step 4: Drop old triggers if they exist
DROP TRIGGER IF EXISTS trigger_new_order_notification ON orders;
DROP TRIGGER IF EXISTS trigger_new_review_notification ON reviews;
DROP TRIGGER IF EXISTS trigger_new_customer_notification ON profiles;

-- Step 5: Create trigger functions

-- Function to create new order notification
CREATE OR REPLACE FUNCTION create_new_order_notification()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert notification for the vendor of the first product in the order
  INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
  SELECT 
    p.vendor_id,
    'new_order',
    'New Order Received',
    'Order #' || NEW.order_number || ' has been placed. Total: ₹' || NEW.total_amount,
    '/vendor/orders/' || NEW.id
  FROM order_items oi
  JOIN products p ON oi.product_id = p.id
  WHERE oi.order_id = NEW.id AND p.vendor_id IS NOT NULL
  LIMIT 1;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to create new review notification
CREATE OR REPLACE FUNCTION create_new_review_notification()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
  SELECT 
    p.vendor_id,
    'new_review',
    'New Review Received',
    'Product "' || p.name || '" received a ' || NEW.rating || '-star review.',
    '/vendor/reviews'
  FROM products p
  WHERE p.id = NEW.product_id AND p.vendor_id IS NOT NULL;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to create new customer notification
CREATE OR REPLACE FUNCTION create_new_customer_notification()
RETURNS TRIGGER AS $$
BEGIN
  -- Only notify for customer role
  IF NEW.role = 'customer' THEN
    -- Notify all vendors
    INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
    SELECT 
      id,
      'new_customer',
      'New Customer Registered',
      'New customer "' || NEW.full_name || '" has joined the platform.',
      '/vendor/customers'
    FROM profiles
    WHERE role = 'vendor';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

RAISE NOTICE '✅ Trigger functions created';

-- Step 6: Create triggers
CREATE TRIGGER trigger_new_order_notification
  AFTER INSERT
  ON orders
  FOR EACH ROW
  EXECUTE FUNCTION create_new_order_notification();

CREATE TRIGGER trigger_new_review_notification
  AFTER INSERT
  ON reviews
  FOR EACH ROW
  EXECUTE FUNCTION create_new_review_notification();

CREATE TRIGGER trigger_new_customer_notification
  AFTER INSERT
  ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION create_new_customer_notification();

RAISE NOTICE '✅ Triggers created successfully';

-- Step 7: Test by creating a test notification
DO $$
DECLARE
    test_vendor_id UUID;
BEGIN
    -- Get first vendor
    SELECT id INTO test_vendor_id FROM profiles WHERE role = 'vendor' LIMIT 1;
    
    IF test_vendor_id IS NOT NULL THEN
        -- Create test notification
        INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
        VALUES (
            test_vendor_id,
            'new_order',
            'Test Notification',
            'If you see this in your vendor dashboard, the notification system is working!',
            '/vendor/dashboard'
        );
        
        RAISE NOTICE '✅ Test notification created for vendor %', test_vendor_id;
    ELSE
        RAISE NOTICE '⚠️ No vendors found in database. Create a vendor account first.';
    END IF;
END $$;

-- Step 8: Verify the setup
DO $$
DECLARE
    notif_count INTEGER;
    vendor_count INTEGER;
    product_count INTEGER;
    product_with_vendor_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO notif_count FROM vendor_notifications;
    SELECT COUNT(*) INTO vendor_count FROM profiles WHERE role = 'vendor';
    SELECT COUNT(*) INTO product_count FROM products;
    SELECT COUNT(*) INTO product_with_vendor_count FROM products WHERE vendor_id IS NOT NULL;
    
    RAISE NOTICE '';
    RAISE NOTICE '========================================';
    RAISE NOTICE '📊 NOTIFICATION SYSTEM STATUS:';
    RAISE NOTICE '========================================';
    RAISE NOTICE '✅ Total notifications: %', notif_count;
    RAISE NOTICE '✅ Total vendors: %', vendor_count;
    RAISE NOTICE '✅ Total products: %', product_count;
    RAISE NOTICE '✅ Products with vendor: %', product_with_vendor_count;
    RAISE NOTICE '';
    
    IF product_with_vendor_count = 0 AND product_count > 0 THEN
        RAISE WARNING '⚠️ No products have vendor_id assigned!';
    ELSIF product_with_vendor_count < product_count THEN
        RAISE WARNING '⚠️ Some products do not have vendor_id assigned (% out of %)', 
            product_count - product_with_vendor_count, product_count;
    ELSE
        RAISE NOTICE '✅ All products have vendor assigned';
    END IF;
    
    RAISE NOTICE '========================================';
    RAISE NOTICE '';
END $$;

-- Done!
SELECT '✅ Notification system setup complete! Restart your backend server and test by:' as message
UNION ALL
SELECT '   1. Registering a new customer (should create notification)'
UNION ALL
SELECT '   2. Placing an order (should create notification)'
UNION ALL
SELECT '   3. Submitting a review (should create notification)'
UNION ALL
SELECT '   4. Check vendor dashboard bell icon for notifications';
