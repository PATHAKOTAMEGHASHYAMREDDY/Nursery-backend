import express from 'express';
import { pool } from '../../config/database.js';
import { authenticate } from '../../middlewares/auth.js';
import { customersOnly } from '../../middlewares/requireRole.js';

const router = express.Router();

// All cart routes require authentication
router.use(authenticate);

// A vendor has no cart: reading gives an empty one, changing it is refused
router.get('/', (req, res, next) =>
  req.user.role === 'vendor'
    ? res.json({ success: true, cart: null, items: [], count: 0, subtotal: 0, totalWeight: 0 })
    : next()
);
router.use(customersOnly);

/**
 * GET /cart - Get user's cart with items
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;

    // Get or create cart for user
    let cart = await pool.query(
      'SELECT * FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cart.rows.length === 0) {
      // Create cart if it doesn't exist
      cart = await pool.query(
        'INSERT INTO carts (user_id) VALUES ($1) RETURNING *',
        [userId]
      );
    }

    const cartId = cart.rows[0].id;

    // Get cart items with product details
    const items = await pool.query(`
      SELECT 
        ci.id,
        ci.quantity,
        ci.created_at,
        ci.updated_at,
        p.id as product_id,
        p.name,
        p.slug,
        p.mrp,
        p.sale_price,
        p.stock_quantity,
        p.weight_kg,
        p.is_active,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as image_url
      FROM cart_items ci
      JOIN products p ON ci.product_id = p.id
      WHERE ci.cart_id = $1
      ORDER BY ci.created_at DESC
    `, [cartId]);

    // Calculate totals
    const subtotal = items.rows.reduce((sum, item) => {
      const price = item.sale_price || item.mrp;
      return sum + (price * item.quantity);
    }, 0);

    const totalWeight = items.rows.reduce((sum, item) => {
      return sum + ((item.weight_kg || 0) * item.quantity);
    }, 0);

    res.json({
      success: true,
      cart: cart.rows[0],
      items: items.rows,
      count: items.rows.reduce((sum, item) => sum + item.quantity, 0),
      subtotal,
      totalWeight
    });
  } catch (error) {
    console.error('Error fetching cart:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch cart', error: 'Failed to fetch cart' });
  }
});

/**
 * POST /cart/items - Add item to cart
 */
router.post('/items', async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId, quantity = 1 } = req.body;

    if (!productId) {
      return res.status(400).json({ success: false, message: 'Product ID is required', error: 'Product ID is required' });
    }

    if (quantity < 1 || !Number.isInteger(quantity)) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive integer', error: 'Quantity must be a positive integer' });
    }

    // Check product exists and is active
    const product = await pool.query(
      'SELECT id, name, stock_quantity, is_active FROM products WHERE id = $1',
      [productId]
    );

    if (product.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Product not found', error: 'Product not found' });
    }

    if (!product.rows[0].is_active) {
      return res.status(400).json({ success: false, message: 'Product is not available', error: 'Product is not available' });
    }

    if (product.rows[0].stock_quantity < quantity) {
      return res.status(400).json({ success: false, message: 'Insufficient stock', error: 'Insufficient stock' });
    }

    // Get or create cart
    let cart = await pool.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cart.rows.length === 0) {
      cart = await pool.query(
        'INSERT INTO carts (user_id) VALUES ($1) RETURNING id',
        [userId]
      );
    }

    const cartId = cart.rows[0].id;

    // Check if item already in cart
    const existing = await pool.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2',
      [cartId, productId]
    );

    let item;
    if (existing.rows.length > 0) {
      // Update quantity
      const newQuantity = existing.rows[0].quantity + quantity;
      
      if (product.rows[0].stock_quantity < newQuantity) {
        return res.status(400).json({ success: false, message: 'Insufficient stock for requested quantity', error: 'Insufficient stock for requested quantity' });
      }

      item = await pool.query(
        'UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
        [newQuantity, existing.rows[0].id]
      );
    } else {
      // Insert new item
      item = await pool.query(
        'INSERT INTO cart_items (cart_id, product_id, quantity) VALUES ($1, $2, $3) RETURNING *',
        [cartId, productId, quantity]
      );
    }

    res.json({
      success: true,
      message: 'Item added to cart',
      item: item.rows[0]
    });
  } catch (error) {
    console.error('Error adding to cart:', error);
    res.status(500).json({ success: false, message: 'Failed to add item to cart', error: 'Failed to add item to cart' });
  }
});

/**
 * PATCH /cart/items/:itemId - Update cart item quantity
 */
router.patch('/items/:itemId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { itemId } = req.params;
    const { quantity } = req.body;

    if (!quantity || quantity < 1 || !Number.isInteger(quantity)) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive integer', error: 'Quantity must be a positive integer' });
    }

    // Verify item belongs to user's cart
    const item = await pool.query(`
      SELECT ci.id, ci.product_id, p.stock_quantity
      FROM cart_items ci
      JOIN carts c ON ci.cart_id = c.id
      JOIN products p ON ci.product_id = p.id
      WHERE ci.id = $1 AND c.user_id = $2
    `, [itemId, userId]);

    if (item.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Cart item not found', error: 'Cart item not found' });
    }

    if (item.rows[0].stock_quantity < quantity) {
      return res.status(400).json({ success: false, message: 'Insufficient stock', error: 'Insufficient stock' });
    }

    // Update quantity
    const updated = await pool.query(
      'UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [quantity, itemId]
    );

    res.json({
      success: true,
      message: 'Cart item updated',
      item: updated.rows[0]
    });
  } catch (error) {
    console.error('Error updating cart item:', error);
    res.status(500).json({ success: false, message: 'Failed to update cart item', error: 'Failed to update cart item' });
  }
});

/**
 * DELETE /cart/items/:itemId - Remove item from cart
 */
router.delete('/items/:itemId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { itemId } = req.params;

    // Verify item belongs to user's cart
    const item = await pool.query(`
      SELECT ci.id
      FROM cart_items ci
      JOIN carts c ON ci.cart_id = c.id
      WHERE ci.id = $1 AND c.user_id = $2
    `, [itemId, userId]);

    if (item.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Cart item not found', error: 'Cart item not found' });
    }

    await pool.query('DELETE FROM cart_items WHERE id = $1', [itemId]);

    res.json({ success: true, message: 'Item removed from cart' });
  } catch (error) {
    console.error('Error removing cart item:', error);
    res.status(500).json({ success: false, message: 'Failed to remove item from cart', error: 'Failed to remove item from cart' });
  }
});

/**
 * DELETE /cart - Clear entire cart
 */
router.delete('/', async (req, res) => {
  try {
    const userId = req.user.id;

    // Get cart
    const cart = await pool.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cart.rows.length > 0) {
      await pool.query('DELETE FROM cart_items WHERE cart_id = $1', [cart.rows[0].id]);
    }

    res.json({ 
      success: true,
      message: 'Cart cleared' 
    });
  } catch (error) {
    console.error('Error clearing cart:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to clear cart' 
    });
  }
});

export default router;

