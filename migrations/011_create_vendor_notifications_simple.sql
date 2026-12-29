-- Migration: Create vendor_notifications table (Simplified)
-- Description: Store notifications for vendors
-- Date: 2026-12-03

-- Create vendor_notifications table
CREATE TABLE IF NOT EXISTS vendor_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  link VARCHAR(500),
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_vendor_id ON vendor_notifications(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_is_read ON vendor_notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_created_at ON vendor_notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_notifications_type ON vendor_notifications(type);

-- Insert some sample notifications for testing
INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
SELECT 
  id,
  'new_order',
  'New Order Received',
  'You have a new order. Check your orders page for details.',
  '/vendor/orders'
FROM profiles
WHERE role = 'vendor'
LIMIT 1;

INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
SELECT 
  id,
  'low_stock',
  'Low Stock Alert',
  'Some products are running low on stock. Please check your inventory.',
  '/vendor/inventory'
FROM profiles
WHERE role = 'vendor'
LIMIT 1;
