import express from 'express';
import { pool } from '../../config/database.js';
import { authenticate } from '../../middlewares/auth.js';
import { customersOnly } from '../../middlewares/requireRole.js';

const router = express.Router();

// All wishlist routes require authentication
router.use(authenticate);

// A vendor has no wishlist: reading gives an empty one, changing it is refused
router.get('/', (req, res, next) =>
  req.user.role === 'vendor'
    ? res.json({ wishlist: null, items: [], count: 0 })
    : next()
);
router.use(customersOnly);

/**
 * GET /wishlist - Get user's wishlist with items
 */
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;

    // Get or create wishlist for user
    let wishlist = await pool.query(
      'SELECT * FROM wishlists WHERE user_id = $1',
      [userId]
    );

    if (wishlist.rows.length === 0) {
      // Create wishlist if it doesn't exist
      wishlist = await pool.query(
        'INSERT INTO wishlists (user_id) VALUES ($1) RETURNING *',
        [userId]
      );
    }

    const wishlistId = wishlist.rows[0].id;

    // Get wishlist items with product details
    const items = await pool.query(`
      SELECT 
        wi.id,
        wi.created_at,
        p.id as product_id,
        p.name,
        p.slug,
        p.mrp,
        p.sale_price,
        p.stock_quantity,
        p.is_active,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as image_url
      FROM wishlist_items wi
      JOIN products p ON wi.product_id = p.id
      WHERE wi.wishlist_id = $1
      ORDER BY wi.created_at DESC
    `, [wishlistId]);

    res.json({
      wishlist: wishlist.rows[0],
      items: items.rows,
      count: items.rows.length
    });
  } catch (error) {
    console.error('Error fetching wishlist:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch wishlist', error: 'Failed to fetch wishlist' });
  }
});

/**
 * POST /wishlist - Add product to wishlist
 */
router.post('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.body;

    if (!productId) {
      return res.status(400).json({ success: false, message: 'Product ID is required', error: 'Product ID is required' });
    }

    // Check product exists
    const product = await pool.query(
      'SELECT id, name FROM products WHERE id = $1',
      [productId]
    );

    if (product.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Product not found', error: 'Product not found' });
    }

    // Get or create wishlist
    let wishlist = await pool.query(
      'SELECT id FROM wishlists WHERE user_id = $1',
      [userId]
    );

    if (wishlist.rows.length === 0) {
      wishlist = await pool.query(
        'INSERT INTO wishlists (user_id) VALUES ($1) RETURNING id',
        [userId]
      );
    }

    const wishlistId = wishlist.rows[0].id;

    // Check if item already in wishlist
    const existing = await pool.query(
      'SELECT id FROM wishlist_items WHERE wishlist_id = $1 AND product_id = $2',
      [wishlistId, productId]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'Product already in wishlist', error: 'Product already in wishlist' });
    }

    // Insert new item
    const item = await pool.query(
      'INSERT INTO wishlist_items (wishlist_id, product_id) VALUES ($1, $2) RETURNING *',
      [wishlistId, productId]
    );

    res.json({
      success: true,
      message: 'Product added to wishlist',
      item: item.rows[0]
    });
  } catch (error) {
    console.error('Error adding to wishlist:', error);
    res.status(500).json({ success: false, message: 'Failed to add product to wishlist', error: 'Failed to add product to wishlist' });
  }
});

/**
 * DELETE /wishlist/:productId - Remove product from wishlist
 */
router.delete('/:productId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.params;

    // Get wishlist
    const wishlist = await pool.query(
      'SELECT id FROM wishlists WHERE user_id = $1',
      [userId]
    );

    if (wishlist.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Wishlist not found', error: 'Wishlist not found' });
    }

    const wishlistId = wishlist.rows[0].id;

    // Delete item
    const result = await pool.query(
      'DELETE FROM wishlist_items WHERE wishlist_id = $1 AND product_id = $2 RETURNING *',
      [wishlistId, productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Product not in wishlist or already removed', error: 'Product not in wishlist or already removed' });
    }

    res.json({ success: true, message: 'Product removed from wishlist' });
  } catch (error) {
    console.error('Error removing from wishlist:', error);
    res.status(500).json({ success: false, message: 'Failed to remove product from wishlist', error: 'Failed to remove product from wishlist' });
  }
});

/**
 * GET /wishlist/check/:productId - Check if product is in wishlist
 */
router.get('/check/:productId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.params;

    const result = await pool.query(`
      SELECT wi.id
      FROM wishlist_items wi
      JOIN wishlists w ON wi.wishlist_id = w.id
      WHERE w.user_id = $1 AND wi.product_id = $2
    `, [userId, productId]);

    res.json({ isInWishlist: result.rows.length > 0 });
  } catch (error) {
    console.error('Error checking wishlist:', error);
    res.status(500).json({ success: false, message: 'Failed to check wishlist', error: 'Failed to check wishlist' });
  }
});

/**
 * DELETE /wishlist - Clear entire wishlist
 */
router.delete('/', async (req, res) => {
  try {
    const userId = req.user.id;

    // Get wishlist
    const wishlist = await pool.query(
      'SELECT id FROM wishlists WHERE user_id = $1',
      [userId]
    );

    if (wishlist.rows.length > 0) {
      await pool.query('DELETE FROM wishlist_items WHERE wishlist_id = $1', [wishlist.rows[0].id]);
    }

    res.json({ success: true, message: 'Wishlist cleared' });
  } catch (error) {
    console.error('Error clearing wishlist:', error);
    res.status(500).json({ success: false, message: 'Failed to clear wishlist', error: 'Failed to clear wishlist' });
  }
});

export default router;

