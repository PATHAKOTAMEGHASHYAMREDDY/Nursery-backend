-- Migration: Create cart tables
-- Description: Add persistent cart storage for logged-in customers
-- Date: 2024-12-03

-- =============================================================================
-- CART TABLES
-- =============================================================================

-- Cart table: One cart per user
CREATE TABLE IF NOT EXISTS carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id) -- One cart per user
);

-- Cart items table: Products in the cart
CREATE TABLE IF NOT EXISTS cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(cart_id, product_id) -- Prevent duplicate items in same cart
);

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_carts_user_id ON carts(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_product_id ON cart_items(product_id);

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Trigger to update carts.updated_at automatically
CREATE OR REPLACE FUNCTION update_carts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_carts_updated_at ON carts;
CREATE TRIGGER trigger_update_carts_updated_at
  BEFORE UPDATE
  ON carts
  FOR EACH ROW
  EXECUTE FUNCTION update_carts_updated_at();

-- Trigger to update cart_items.updated_at automatically
CREATE OR REPLACE FUNCTION update_cart_items_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_cart_items_updated_at ON cart_items;
CREATE TRIGGER trigger_update_cart_items_updated_at
  BEFORE UPDATE
  ON cart_items
  FOR EACH ROW
  EXECUTE FUNCTION update_cart_items_updated_at();

-- Trigger to update parent cart timestamp when items change
CREATE OR REPLACE FUNCTION update_cart_timestamp_on_items()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE carts SET updated_at = NOW() WHERE id = OLD.cart_id;
    RETURN OLD;
  ELSE
    UPDATE carts SET updated_at = NOW() WHERE id = NEW.cart_id;
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_cart_timestamp_on_items ON cart_items;
CREATE TRIGGER trigger_update_cart_timestamp_on_items
  AFTER INSERT OR UPDATE OR DELETE
  ON cart_items
  FOR EACH ROW
  EXECUTE FUNCTION update_cart_timestamp_on_items();

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE carts IS 'User shopping carts (one per customer)';
COMMENT ON TABLE cart_items IS 'Products in user carts with quantities';

COMMENT ON COLUMN carts.user_id IS 'Reference to profiles table (customer only)';
COMMENT ON COLUMN cart_items.cart_id IS 'Reference to parent cart';
COMMENT ON COLUMN cart_items.product_id IS 'Reference to product';
COMMENT ON COLUMN cart_items.quantity IS 'Number of units (must be positive integer)';
