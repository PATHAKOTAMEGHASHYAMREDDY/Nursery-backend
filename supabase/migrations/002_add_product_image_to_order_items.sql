-- Add product_image_url column to order_items table
-- This stores a snapshot of the product image at the time of order

ALTER TABLE order_items 
ADD COLUMN product_image_url TEXT;

-- Add index for better query performance
CREATE INDEX idx_order_items_created ON order_items(created_at DESC);

-- Update existing order items to include product images
-- This will fetch the first image from product_images for each product
UPDATE order_items oi
SET product_image_url = (
    SELECT pi.image_url 
    FROM product_images pi 
    WHERE pi.product_id = oi.product_id 
    ORDER BY pi.display_order 
    LIMIT 1
)
WHERE oi.product_id IS NOT NULL;
