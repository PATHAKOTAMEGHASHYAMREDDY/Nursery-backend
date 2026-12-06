-- ============================================================================
-- SEED DATA FOR PLANT NURSERY
-- ============================================================================

-- Note: Vendor account should be created using the createVendor.js script
-- This seed file contains sample categories and products

-- ============================================================================
-- SHOP SETTINGS (REMOVED - Table dropped in migration 014)
-- ============================================================================
-- The shop_settings table is not used by any API routes and has been removed.
-- If you need shop configuration, consider using environment variables or a config file.

-- ============================================================================
-- CATEGORIES
-- ============================================================================
INSERT INTO categories (name, slug, description, display_order, is_active) VALUES
('Indoor Plants', 'indoor-plants', 'Beautiful plants perfect for indoor spaces', 1, TRUE),
('Outdoor Plants', 'outdoor-plants', 'Hardy plants for gardens and outdoor areas', 2, TRUE),
('Flowering Plants', 'flowering-plants', 'Colorful flowering plants to brighten your space', 3, TRUE),
('Succulents & Cacti', 'succulents-cacti', 'Low-maintenance succulents and cacti', 4, TRUE),
('Herbs & Vegetables', 'herbs-vegetables', 'Grow your own fresh herbs and vegetables', 5, TRUE),
('Trees & Shrubs', 'trees-shrubs', 'Ornamental and fruit-bearing trees', 6, TRUE),
('Seeds', 'seeds', 'Quality seeds for your garden', 7, TRUE),
('Pots & Planters', 'pots-planters', 'Beautiful pots and planters for your plants', 8, TRUE);

-- Get category IDs for reference
-- You'll need to replace these with actual UUIDs after running the migration

-- ============================================================================
-- SAMPLE PRODUCTS
-- ============================================================================
-- Note: Replace category_id with actual UUIDs from your categories table

-- Indoor Plants Examples
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Money Plant (Pothos)', 'money-plant-pothos', (SELECT id FROM categories WHERE slug = 'indoor-plants'), 'Easy to care for, air-purifying indoor plant. Perfect for beginners. Can be grown in soil or water.', 299.00, 249.00, 50, 1.5, 30, '6 inch pot', 'Water when soil is dry. Indirect sunlight. Easy maintenance.', TRUE, TRUE),
('Snake Plant (Sansevieria)', 'snake-plant-sansevieria', (SELECT id FROM categories WHERE slug = 'indoor-plants'), 'Low maintenance, air-purifying plant. Perfect for bedrooms and offices. Very hardy.', 399.00, 349.00, 40, 2.0, 40, '8 inch pot', 'Water once every 2-3 weeks. Can tolerate low light. Very easy to care.', TRUE, TRUE),
('Peace Lily', 'peace-lily', (SELECT id FROM categories WHERE slug = 'indoor-plants'), 'Beautiful white flowers. Excellent air purifier. Thrives in low to medium light.', 499.00, 449.00, 30, 2.5, 45, '8 inch pot', 'Keep soil moist. Indirect sunlight. Mist leaves occasionally.', FALSE, TRUE),
('ZZ Plant', 'zz-plant', (SELECT id FROM categories WHERE slug = 'indoor-plants'), 'Extremely drought tolerant. Perfect for low-light areas. Almost indestructible.', 599.00, 549.00, 25, 3.0, 50, '10 inch pot', 'Water every 2-3 weeks. Low to bright indirect light. Very low maintenance.', TRUE, TRUE);

-- Outdoor Plants Examples
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Hibiscus Plant', 'hibiscus-plant', (SELECT id FROM categories WHERE slug = 'outdoor-plants'), 'Beautiful flowering plant with large colorful blooms. Great for gardens and balconies.', 349.00, 299.00, 35, 2.0, 60, '8 inch pot', 'Full sunlight. Water daily. Fertilize monthly.', TRUE, TRUE),
('Bougainvillea', 'bougainvillea', (SELECT id FROM categories WHERE slug = 'outdoor-plants'), 'Vibrant flowering climber. Available in multiple colors. Very hardy once established.', 449.00, 399.00, 28, 2.5, 70, '10 inch pot', 'Full sunlight. Water when dry. Prune regularly.', FALSE, TRUE),
('Jasmine Plant', 'jasmine-plant', (SELECT id FROM categories WHERE slug = 'outdoor-plants'), 'Fragrant white flowers. Perfect for gardens and balconies. Climber variety.', 299.00, 249.00, 32, 1.8, 50, '8 inch pot', 'Full to partial sunlight. Regular watering. Fragrant blooms.', TRUE, TRUE);

-- Flowering Plants
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Marigold Plant', 'marigold-plant', (SELECT id FROM categories WHERE slug = 'flowering-plants'), 'Bright orange and yellow flowers. Great for festivals and gardens. Easy to grow.', 149.00, 129.00, 60, 1.0, 25, '6 inch pot', 'Full sunlight. Water regularly. Deadhead spent flowers.', FALSE, TRUE),
('Rose Plant (Red)', 'rose-plant-red', (SELECT id FROM categories WHERE slug = 'flowering-plants'), 'Classic red roses. Fragrant blooms. Perfect for gardens and gift.', 599.00, 549.00, 20, 3.0, 55, '10 inch pot', 'Full sunlight. Regular watering. Prune after flowering.', TRUE, TRUE),
('Petunia Plant', 'petunia-plant', (SELECT id FROM categories WHERE slug = 'flowering-plants'), 'Colorful seasonal flowers. Great for hanging baskets and pots.', 199.00, 179.00, 45, 1.2, 20, '6 inch pot', 'Full sunlight. Keep soil moist. Fertilize weekly.', FALSE, TRUE);

-- Succulents & Cacti
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Jade Plant', 'jade-plant', (SELECT id FROM categories WHERE slug = 'succulents-cacti'), 'Lucky plant with thick fleshy leaves. Very easy to care. Bring prosperity.', 249.00, 199.00, 40, 1.0, 20, '6 inch pot', 'Bright light. Water sparingly. Very low maintenance.', TRUE, TRUE),
('Aloe Vera', 'aloe-vera', (SELECT id FROM categories WHERE slug = 'succulents-cacti'), 'Medicinal plant. Great for skin care. Easy to grow and maintain.', 199.00, 149.00, 55, 1.2, 25, '6 inch pot', 'Bright indirect light. Water when dry. Medicinal uses.', TRUE, TRUE),
('Cactus Collection (Set of 3)', 'cactus-collection-set', (SELECT id FROM categories WHERE slug = 'succulents-cacti'), 'Assorted mini cacti. Perfect for desks and shelves. Very low maintenance.', 399.00, 349.00, 30, 0.8, 15, '4 inch pots', 'Bright light. Water once a month. Desert plants.', FALSE, TRUE);

-- Herbs & Vegetables
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Mint Plant', 'mint-plant', (SELECT id FROM categories WHERE slug = 'herbs-vegetables'), 'Fresh mint for teas, cooking, and mojitos. Grows quickly. Very aromatic.', 149.00, 129.00, 50, 0.8, 20, '6 inch pot', 'Partial sunlight. Keep moist. Harvest regularly.', FALSE, TRUE),
('Curry Leaf Plant', 'curry-leaf-plant', (SELECT id FROM categories WHERE slug = 'herbs-vegetables'), 'Essential for Indian cooking. Fresh aromatic leaves. Easy to grow.', 249.00, 199.00, 35, 1.5, 40, '8 inch pot', 'Full sunlight. Regular watering. Harvest as needed.', TRUE, TRUE),
('Tomato Plant', 'tomato-plant', (SELECT id FROM categories WHERE slug = 'herbs-vegetables'), 'Grow fresh tomatoes at home. Perfect for balcony gardens. High yielding variety.', 199.00, 179.00, 28, 1.2, 35, '10 inch grow bag', 'Full sunlight. Daily watering. Support with stakes.', FALSE, TRUE),
('Basil (Tulsi)', 'basil-tulsi', (SELECT id FROM categories WHERE slug = 'herbs-vegetables'), 'Holy basil. Medicinal and aromatic. Perfect for home gardens.', 149.00, 129.00, 45, 0.8, 25, '6 inch pot', 'Full sunlight. Regular watering. Pinch tips for bushier growth.', TRUE, TRUE);

-- Trees & Shrubs
INSERT INTO products (name, slug, category_id, description, mrp, sale_price, stock_quantity, weight_kg, height_cm, bag_size, plant_care, is_featured, is_active) VALUES
('Neem Tree', 'neem-tree', (SELECT id FROM categories WHERE slug = 'trees-shrubs'), 'Medicinal tree. Great for large gardens. Natural pest repellent.', 799.00, 699.00, 15, 5.0, 100, '12 inch pot', 'Full sunlight. Drought tolerant once established.', FALSE, TRUE),
('Lemon Tree', 'lemon-tree', (SELECT id FROM categories WHERE slug = 'trees-shrubs'), 'Grow fresh lemons at home. Fragrant flowers. Productive variety.', 999.00, 899.00, 10, 6.0, 90, '14 inch pot', 'Full sunlight. Regular watering. Fertilize monthly.', TRUE, TRUE);

-- ============================================================================
-- SHIPPING RATES (REMOVED - Table dropped in migration 010)
-- ============================================================================
-- The shipping_rates table was replaced by shipping_zones in migration 010.
-- Shipping is now configured per state using the shipping_zones table.
-- To add shipping zones, use the states table and configure rates per state.

-- ============================================================================
-- SAMPLE COUPONS
-- ============================================================================
INSERT INTO coupons (code, description, discount_type, discount_value, min_order_value, max_discount, usage_limit, valid_from, valid_to, is_active) VALUES
('WELCOME10', 'Welcome offer for new customers - 10% off', 'percentage', 10, 500, 200, 100, NOW(), NOW() + INTERVAL '30 days', TRUE),
('PLANT50', 'Flat ₹50 off on orders above ₹999', 'fixed', 50, 999, NULL, 200, NOW(), NOW() + INTERVAL '60 days', TRUE),
('GREENLOVE', '15% off on all purchases', 'percentage', 15, 1000, 500, 50, NOW(), NOW() + INTERVAL '15 days', TRUE);

-- ============================================================================
-- SAMPLE BANNERS
-- ============================================================================
-- Note: You'll need to upload actual images and update these URLs
INSERT INTO banners (title, image_url, link_url, display_order, is_active) VALUES
('Summer Sale - 20% Off All Indoor Plants', 'https://via.placeholder.com/1200x400?text=Summer+Sale', '/shop?category=indoor-plants', 1, TRUE),
('New Arrivals - Exotic Succulents', 'https://via.placeholder.com/1200x400?text=New+Arrivals', '/shop?category=succulents-cacti', 2, TRUE),
('Grow Your Own Herbs', 'https://via.placeholder.com/1200x400?text=Herbs+Garden', '/shop?category=herbs-vegetables', 3, TRUE);

-- ============================================================================
-- NOTES
-- ============================================================================
-- 1. Run this seed after creating the vendor account using createVendor.js
-- 2. Update banner image URLs with actual images from your object storage
-- 3. Adjust stock quantities and prices as needed
-- 4. Add product images using the vendor dashboard after setup
-- 5. Unused tables removed in migration 014:
--    - shop_settings (config via env vars instead)
--    - contact_messages (form not connected)
--    - stock_movements (logging commented out)
--    - shipping_zone_pincodes (not used by shippingRoutes.js)
-- 6. Shipping configuration:
--    - shipping_rates table was dropped in migration 010
--    - shipping_zones table is used for state-based shipping (created in migration 012)
--    - See migration 012 for default shipping rates per state

