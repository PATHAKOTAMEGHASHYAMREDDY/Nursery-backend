import express from 'express';
import { query, transaction } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';
import { recordStockChanges } from '../../utils/orderHelpers.js';
import { AppError } from '../../utils/errors.js';

const router = express.Router();

/**
 * Get inventory overview
 * GET /api/v1/vendor/inventory
 */
router.get('/', async (req, res) => {
  try {
    const { search, low_stock } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

    let queryText = `
      SELECT 
        p.id,
        p.name,
        p.slug,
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

    queryText += ` ORDER BY p.stock_quantity ASC, p.name ASC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);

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
        page,
        limit,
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

    // Lock the product so an order placed at the same moment is not overwritten
    const change = await transaction(async (client) => {
      const currentResult = await client.query(
        'SELECT stock_quantity FROM products WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (currentResult.rows.length === 0) return null;

      const currentStock = currentResult.rows[0].stock_quantity;
      let newStock = inputQuantity;
      if (adjustment_type === 'increase') newStock = currentStock + inputQuantity;
      if (adjustment_type === 'decrease') newStock = Math.max(0, currentStock - inputQuantity);

      const result = await client.query(
        'UPDATE products SET stock_quantity = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
        [newStock, id]
      );
      return { product: result.rows[0], currentStock, newStock };
    });

    if (!change) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const { product, currentStock, newStock } = change;

    res.json({
      success: true,
      message: 'Stock updated successfully',
      product,
      previous_stock: currentStock,
      new_stock: newStock
    });

    recordStockChanges([{
      productId: product.id,
      productName: product.name,
      type: 'adjustment',
      previousStock: currentStock,
      newStock,
      notes: reason || 'Manual adjustment'
    }], req.user.id);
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
        const quantity = Number(update?.stock_quantity);
        if (!Number.isInteger(quantity) || quantity < 0) {
          throw new AppError('Stock quantity must be a whole number, 0 or more', 400);
        }

        // `old` reads the stock before the change
        const result = await query(
          `UPDATE products p
           SET stock_quantity = $1, updated_at = NOW()
           FROM (SELECT id, stock_quantity FROM products WHERE id = $2 FOR UPDATE) old
           WHERE p.id = old.id
           RETURNING p.id, p.name, p.stock_quantity, old.stock_quantity as previous_stock`,
          [quantity, update.id]
        );

        if (result.rows.length === 0) throw new AppError('Product not found', 404);

        const { previous_stock, ...product } = result.rows[0];
        results.push({ success: true, product });
        await recordStockChanges([{
          productId: product.id,
          productName: product.name,
          type: 'adjustment',
          previousStock: previous_stock,
          newStock: product.stock_quantity,
          notes: 'Bulk update'
        }], req.user.id);
      } catch (err) {
        results.push({
          success: false,
          id: update?.id,
          error: err instanceof AppError ? err.message : 'Could not update this product'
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
        p.slug,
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
