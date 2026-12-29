-- ========================================
-- SIMPLE NOTIFICATION SYSTEM SETUP
-- No vendor_id required - all vendors get all notifications
-- ========================================

-- Step 1: Create vendor_notifications table if it doesn't exist
CREATE TABLE IF NOT EXISTS vendor_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL, -- 'new_order', 'new_review', 'new_customer'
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

-- Step 2: Create a test notification for each vendor
DO $$
DECLARE
    vendor_record RECORD;
    notif_count INT;
BEGIN
    FOR vendor_record IN 
        SELECT id, email FROM profiles WHERE role = 'vendor'
    LOOP
        -- Create test notification
        INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
        VALUES (
            vendor_record.id,
            'new_order',
            '🎉 Notification System Active',
            'If you see this in your vendor dashboard bell icon, the notification system is working correctly!',
            '/vendor/dashboard'
        );
        
        RAISE NOTICE '✅ Test notification created for vendor: %', vendor_record.email;
    END LOOP;
    
    SELECT COUNT(*) INTO notif_count FROM vendor_notifications;
    RAISE NOTICE '';
    RAISE NOTICE '========================================';
    RAISE NOTICE '✅ Total notifications in database: %', notif_count;
    RAISE NOTICE '========================================';
    RAISE NOTICE '';
END $$;

-- Step 3: Show verification info
SELECT 
    'vendor_notifications table' as item,
    COUNT(*)::text as count
FROM vendor_notifications
UNION ALL
SELECT 
    'vendors in system' as item,
    COUNT(*)::text as count
FROM profiles WHERE role = 'vendor'
UNION ALL
SELECT 
    'unread notifications' as item,
    COUNT(*)::text as count
FROM vendor_notifications WHERE is_read = FALSE;

-- Done!
SELECT '✅ Setup complete! Now:' as next_steps
UNION ALL SELECT '   1. Restart your backend server (npm run dev)'
UNION ALL SELECT '   2. Login to vendor dashboard'
UNION ALL SELECT '   3. Click the bell icon - you should see the test notification'
UNION ALL SELECT '   4. Try registering a new customer, placing an order, or submitting a review';
