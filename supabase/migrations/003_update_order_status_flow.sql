-- Update order status flow to match the new 5-step process
-- Order Placed -> Confirmed -> Payment Completed -> Shipped -> Delivered

-- Add expected_delivery_date and shipped_at columns
ALTER TABLE orders 
ADD COLUMN expected_delivery_date TIMESTAMP WITH TIME ZONE,
ADD COLUMN shipped_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN confirmed_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN payment_completed_at TIMESTAMP WITH TIME ZONE;

-- Drop the old status constraint
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

-- Add new status constraint with the proper flow
ALTER TABLE orders 
ADD CONSTRAINT orders_status_check 
CHECK (status IN (
    'pending',          -- Order placed, waiting for confirmation
    'confirmed',        -- Order confirmed by system
    'paid',            -- Payment completed
    'shipped',         -- Shipped by vendor (vendor controlled)
    'delivered',       -- Delivered (vendor controlled)
    'cancelled'        -- Cancelled
));

-- Update existing orders to match new status flow
-- Map old statuses to new ones
UPDATE orders 
SET status = CASE 
    WHEN status = 'pending_payment' THEN 'pending'
    WHEN status = 'processing' THEN 'confirmed'
    WHEN status = 'packed' THEN 'confirmed'
    ELSE status
END
WHERE status IN ('pending_payment', 'processing', 'packed');

-- Create index on new timestamp columns
CREATE INDEX idx_orders_shipped_at ON orders(shipped_at);
CREATE INDEX idx_orders_expected_delivery ON orders(expected_delivery_date);
