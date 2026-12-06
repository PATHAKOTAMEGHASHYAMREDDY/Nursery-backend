import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get inventory overview
 * GET /api/v1/vendor/inventory
 */
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, low_stock } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT 
        p.id,
        p.name,
        p.stock_quantity,
        p.sale_price as price,
        c.name as category_name,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as image_url
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    if (search) {
      queryText += ` AND p.name ILIKE $${paramIndex}`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    if (low_stock === 'true') {
      queryText += ` AND p.stock_quantity <= 10`;
    }

    queryText += ` ORDER BY p.stock_quantity ASC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Get total count
    let countQuery = 'SELECT COUNT(*) FROM products p WHERE 1=1';
    const countParams = [];
    let countParamIndex = 1;

    if (search) {
      countQuery += ` AND p.name ILIKE $${countParamIndex}`;
      countParams.push(`%${search}%`);
      countParamIndex++;
    }

    if (low_stock === 'true') {
      countQuery += ` AND p.stock_quantity <= 10`;
    }

    const [inventoryResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams)
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    // Get inventory stats
    const statsQuery = `
      SELECT 
        COUNT(*) as total_products,
        SUM(stock_quantity) as total_stock,
        COUNT(*) FILTER (WHERE stock_quantity <= 10) as low_stock_count,
        COUNT(*) FILTER (WHERE stock_quantity = 0) as out_of_stock_count
      FROM products
    `;
    const statsResult = await query(statsQuery);

    res.json({
      success: true,
      inventory: inventoryResult.rows,
      stats: statsResult.rows[0],
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: totalPages
      }
    });
  } catch (error) {
    console.error('Get inventory error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory'
    });
  }
});

/**
 * Update product stock
 * PUT /api/v1/vendor/inventory/:id
 */
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { stock_quantity, adjustment_type, reason } = req.body;

    if (stock_quantity === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Stock quantity is required'
      });
    }

    // Validate stock_quantity is a valid number (fix: prevent NaN)
    const inputQuantity = parseInt(stock_quantity, 10);
    if (isNaN(inputQuantity) || inputQuantity < 0) {
      return res.status(400).json({
        success: false,
        message: 'Stock quantity must be a valid non-negative number'
      });
    }

    // Get current stock
    const currentQuery = 'SELECT stock_quantity FROM products WHERE id = $1';
    const currentResult = await query(currentQuery, [id]);

    if (currentResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const currentStock = currentResult.rows[0].stock_quantity;
    let newStock = inputQuantity;

    // If adjustment_type is provided, calculate new stock
    if (adjustment_type) {
      if (adjustment_type === 'increase') {
        newStock = currentStock + inputQuantity;
      } else if (adjustment_type === 'decrease') {
        newStock = currentStock - inputQuantity;
        if (newStock < 0) newStock = 0;
      }
    }

    // Ensure newStock is never negative (fix: applies to direct updates too)
    if (newStock < 0) {
      return res.status(400).json({
        success: false,
        message: 'Stock quantity cannot be negative'
      });
    }

    // Update stock
    const updateQuery = `
      UPDATE products
      SET stock_quantity = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    const result = await query(updateQuery, [newStock, id]);

    // Log stock movement (optional - if you have stock_movements table)
    // const logQuery = `
    //   INSERT INTO stock_movements (product_id, quantity_change, reason, previous_quantity, new_quantity)
    //   VALUES ($1, $2, $3, $4, $5)
    // `;
    // await query(logQuery, [id, newStock - currentStock, reason || 'Manual adjustment', currentStock, newStock]);

    res.json({
      success: true,
      message: 'Stock updated successfully',
      product: result.rows[0],
      previous_stock: currentStock,
      new_stock: newStock
    });
  } catch (error) {
    console.error('Update stock error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update stock'
    });
  }
});

/**
 * Bulk update stock
 * POST /api/v1/vendor/inventory/bulk-update
 */
router.post('/bulk-update', async (req, res) => {
  try {
    const { updates } = req.body; // Array of { id, stock_quantity }

    if (!updates || !Array.isArray(updates)) {
      return res.status(400).json({
        success: false,
        message: 'Updates array is required'
      });
    }

    const results = [];

    for (const update of updates) {
      try {
        const updateQuery = `
          UPDATE products
          SET stock_quantity = $1, updated_at = NOW()
          WHERE id = $2
          RETURNING id, name, stock_quantity
        `;
        const result = await query(updateQuery, [update.stock_quantity, update.id]);
        
        if (result.rows.length > 0) {
          results.push({
            success: true,
            product: result.rows[0]
          });
        }
      } catch (err) {
        results.push({
          success: false,
          id: update.id,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      message: 'Bulk update completed',
      results
    });
  } catch (error) {
    console.error('Bulk update error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to perform bulk update'
    });
  }
});

/**
 * Get low stock alerts
 * GET /api/v1/vendor/inventory/alerts
 */
router.get('/alerts', async (req, res) => {
  try {
    const alertQuery = `
      SELECT 
        p.id,
        p.name,
        p.stock_quantity,
        p.sale_price as price,
        c.name as category_name,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as image_url
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.stock_quantity <= 10 AND p.is_active = true
      ORDER BY p.stock_quantity ASC
      LIMIT 50
    `;

    const result = await query(alertQuery);

    res.json({
      success: true,
      alerts: result.rows,
      count: result.rows.length
    });
  } catch (error) {
    console.error('Get alerts error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch alerts'
    });
  }
});

export default router;
