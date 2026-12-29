-- Migration: Create vendor_notifications table (FIXED)
-- Description: Store notifications for vendors (low stock, new orders, reviews, customers)
-- Date: 2024-12-03
-- Fixed: Removed broken inventory table trigger (inventory doesn't exist, stock is in products.stock_quantity)

-- Create vendor_notifications table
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

-- Function to create low stock notification (operates on products table)
CREATE OR REPLACE FUNCTION create_low_stock_notification()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if stock is low (between 1 and 10)
  IF NEW.stock_quantity > 0 AND NEW.stock_quantity <= 10 AND (OLD.stock_quantity IS NULL OR OLD.stock_quantity > 10) THEN
    INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
    VALUES (
      NEW.vendor_id,
      'low_stock',
      'Low Stock Alert',
      'Product "' || NEW.name || '" is running low. Only ' || NEW.stock_quantity || ' units left.',
      '/vendor/inventory'
    );
  END IF;
  
  -- Check if out of stock
  IF NEW.stock_quantity = 0 AND (OLD.stock_quantity IS NULL OR OLD.stock_quantity > 0) THEN
    INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
    VALUES (
      NEW.vendor_id,
      'out_of_stock',
      'Out of Stock',
      'Product "' || NEW.name || '" is now out of stock.',
      '/vendor/inventory'
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for low stock notifications (on products table, not inventory)
DROP TRIGGER IF EXISTS trigger_low_stock_notification ON products;
CREATE TRIGGER trigger_low_stock_notification
  AFTER INSERT OR UPDATE OF stock_quantity
  ON products
  FOR EACH ROW
  EXECUTE FUNCTION create_low_stock_notification();

-- Function to create new order notification
CREATE OR REPLACE FUNCTION create_new_order_notification()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
  SELECT 
    p.vendor_id,
    'new_order',
    'New Order Received',
    'Order #' || NEW.order_number || ' has been placed. Total: ₹' || NEW.total_amount,
    '/vendor/orders/' || NEW.id
  FROM order_items oi
  JOIN products p ON oi.product_id = p.id
  WHERE oi.order_id = NEW.id
  LIMIT 1;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for new order notifications
DROP TRIGGER IF EXISTS trigger_new_order_notification ON orders;
CREATE TRIGGER trigger_new_order_notification
  AFTER INSERT
  ON orders
  FOR EACH ROW
  EXECUTE FUNCTION create_new_order_notification();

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
  WHERE p.id = NEW.product_id;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for new review notifications
DROP TRIGGER IF EXISTS trigger_new_review_notification ON reviews;
CREATE TRIGGER trigger_new_review_notification
  AFTER INSERT
  ON reviews
  FOR EACH ROW
  EXECUTE FUNCTION create_new_review_notification();

-- Function to create new customer notification
CREATE OR REPLACE FUNCTION create_new_customer_notification()
RETURNS TRIGGER AS $$
BEGIN
  -- Only notify for customer role
  IF NEW.role = 'customer' THEN
    -- Notify all vendors (you might want to adjust this logic)
    INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
    SELECT 
      id,
      'new_customer',
      'New Customer Registered',
      'New customer "' || NEW.full_name || '" has registered.',
      '/vendor/customers'
    FROM profiles
    WHERE role = 'vendor'
    LIMIT 1; -- Or notify specific vendor
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for new customer notifications
DROP TRIGGER IF EXISTS trigger_new_customer_notification ON profiles;
CREATE TRIGGER trigger_new_customer_notification
  AFTER INSERT
  ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION create_new_customer_notification();

-- Clean up old notifications (keep last 100 per vendor)
CREATE OR REPLACE FUNCTION cleanup_old_notifications()
RETURNS void AS $$
BEGIN
  DELETE FROM vendor_notifications
  WHERE id IN (
    SELECT id
    FROM (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY vendor_id ORDER BY created_at DESC) as rn
      FROM vendor_notifications
    ) sub
    WHERE rn > 100
  );
END;
$$ LANGUAGE plpgsql;

-- You can run this periodically or set up a cron job
-- SELECT cleanup_old_notifications();
