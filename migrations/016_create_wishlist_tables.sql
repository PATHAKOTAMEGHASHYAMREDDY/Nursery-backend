-- Migration: Create wishlist tables
-- Description: Add persistent wishlist storage for logged-in customers
-- Date: 2024-12-03

-- =============================================================================
-- WISHLIST TABLES
-- =============================================================================

-- Wishlist table: One wishlist per user
CREATE TABLE IF NOT EXISTS wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id) -- One wishlist per user
);

-- Wishlist items table: Products in the wishlist
CREATE TABLE IF NOT EXISTS wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id UUID NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(wishlist_id, product_id) -- Prevent duplicate items in same wishlist
);

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_wishlists_user_id ON wishlists(user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_wishlist_id ON wishlist_items(wishlist_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_product_id ON wishlist_items(product_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_created_at ON wishlist_items(created_at DESC);

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Trigger to update wishlists.updated_at automatically
CREATE OR REPLACE FUNCTION update_wishlists_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_wishlists_updated_at ON wishlists;
CREATE TRIGGER trigger_update_wishlists_updated_at
  BEFORE UPDATE
  ON wishlists
  FOR EACH ROW
  EXECUTE FUNCTION update_wishlists_updated_at();

-- Trigger to update parent wishlist timestamp when items change
CREATE OR REPLACE FUNCTION update_wishlist_timestamp_on_items()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE wishlists SET updated_at = NOW() WHERE id = OLD.wishlist_id;
    RETURN OLD;
  ELSE
    UPDATE wishlists SET updated_at = NOW() WHERE id = NEW.wishlist_id;
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_wishlist_timestamp_on_items ON wishlist_items;
CREATE TRIGGER trigger_update_wishlist_timestamp_on_items
  AFTER INSERT OR UPDATE OR DELETE
  ON wishlist_items
  FOR EACH ROW
  EXECUTE FUNCTION update_wishlist_timestamp_on_items();

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE wishlists IS 'User wishlists (one per customer)';
COMMENT ON TABLE wishlist_items IS 'Products saved to wishlist (no quantity)';

COMMENT ON COLUMN wishlists.user_id IS 'Reference to profiles table (customer only)';
COMMENT ON COLUMN wishlist_items.wishlist_id IS 'Reference to parent wishlist';
COMMENT ON COLUMN wishlist_items.product_id IS 'Reference to product';
COMMENT ON COLUMN wishlist_items.created_at IS 'When product was added to wishlist (for sorting)';
