-- Migration: Drop shipping_rates table
-- Description: Remove shipping rates feature from vendor management
-- Date: 2026-12-03

-- Drop the shipping_rates table
DROP TABLE IF EXISTS shipping_rates CASCADE;

-- Note: This removes the shipping rates management feature from the vendor side.
-- Shipping costs are now handled through fixed rates or other mechanisms.
