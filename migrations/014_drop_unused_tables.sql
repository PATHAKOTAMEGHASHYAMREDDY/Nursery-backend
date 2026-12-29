-- =====================================================================
-- Migration: 014_drop_unused_tables.sql
-- Description: Remove tables that are not used by any active API routes
-- Date: 2024
-- =====================================================================

-- Drop unused tables (safe to remove as no routes query them)

-- 1. Drop shipping_zone_pincodes (not used by shippingRoutes.js)
DROP TABLE IF EXISTS shipping_zone_pincodes CASCADE;

-- 2. Drop shop_settings (no routes use this)
DROP TABLE IF EXISTS shop_settings CASCADE;

-- 3. Drop contact_messages (contact form not connected)
DROP TABLE IF EXISTS contact_messages CASCADE;

-- 4. Drop stock_movements (logging is commented out)
DROP TABLE IF EXISTS stock_movements CASCADE;

-- Note: These tables were created but never integrated with any API routes.
-- They can be recreated later if needed by reverting this migration.

-- Note: shipping_rates was already dropped in migration 010 and replaced by shipping_zones.
-- The shipping_zones table is actively used by shippingRoutes.js and should NOT be dropped.
