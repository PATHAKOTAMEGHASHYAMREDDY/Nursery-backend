import express from 'express';
import { query } from '../config/database.js';
import pool from '../config/database.js';
import { authenticate } from '../middlewares/auth.js';
import { notifyNewOrder } from '../utils/notifications.js';

const router = express.Router();

// Get user orders (with pagination and filters)
router.get('/', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 10, status } = req.query;
    const offset = (page - 1) * limit;

    // Build query with optional status filter
    let queryText = `
      SELECT 
        o.id,
        o.order_number,
        o.status,
        o.payment_status,
        o.total_amount::numeric as total_amount,
        o.created_at,
        o.updated_at,
        COUNT(oi.id)::integer as items_count
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.user_id = $1
    `;

    const queryParams = [userId];
    let paramIndex = 2;

    if (status) {
      queryText += ` AND o.status = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }

    queryText += `
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    queryParams.push(parseInt(limit), offset);

    // Get total count
    let countQuery = 'SELECT COUNT(*)::integer as count FROM orders WHERE user_id = $1';
    const countParams = [userId];
    if (status) {
      countQuery += ' AND status = $2';
      countParams.push(status);
    }

    const [ordersResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams)
    ]);

    // Get order items with images for each order
    const ordersWithItems = await Promise.all(
      ordersResult.rows.map(async (order) => {
        const itemsQuery = `
          SELECT 
            oi.id,
            oi.product_name,
            oi.product_image_url as product_image
          FROM order_items oi
          WHERE oi.order_id = $1
          ORDER BY oi.created_at
          LIMIT 4
        `;
        const itemsResult = await query(itemsQuery, [order.id]);
        return {
          ...order,
          items: itemsResult.rows
        };
      })
    );

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      orders: ordersWithItems,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: totalPages
      }
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: error.message
    });
  }
});

// Get single order by ID or order_number
router.get('/:identifier', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { identifier } = req.params;

    // Check if identifier is UUID or order_number
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    
    // Get order details
    const orderQuery = `
      SELECT o.*
      FROM orders o
      WHERE (o.${isUUID ? 'id' : 'order_number'} = $1) AND o.user_id = $2
    `;
    const orderResult = await query(orderQuery, [identifier, userId]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const order = orderResult.rows[0];

    // Get order items
    const itemsQuery = `
      SELECT 
        oi.id,
        oi.product_id,
        oi.product_name,
        oi.product_slug,
        oi.quantity,
        oi.mrp,
        oi.sale_price,
        oi.subtotal,
        oi.product_image_url as product_image
      FROM order_items oi
      WHERE oi.order_id = $1
      ORDER BY oi.created_at
    `;
    const itemsResult = await query(itemsQuery, [order.id]);

    order.items = itemsResult.rows;

    res.json({
      success: true,
      order
    });
  } catch (error) {
    console.error('Get order detail error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order details'
    });
  }
});

// Cancel order
router.post('/:orderId/cancel', authenticate, async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const userId = req.user.id;
    const { orderId } = req.params;
    const { reason } = req.body;

    // Check if order exists and belongs to user
    const orderQuery = 'SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE';
    const orderResult = await client.query(orderQuery, [orderId, userId]);

    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const order = orderResult.rows[0];

    // Check if order can be cancelled (fix: include 'pending' for COD orders)
    if (!['pending', 'paid', 'processing'].includes(order.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Order cannot be cancelled at this stage'
      });
    }

    // SECURITY FIX: Restore stock when order is cancelled
    const orderItemsQuery = `SELECT product_id, quantity FROM order_items WHERE order_id = $1`;
    const orderItems = await client.query(orderItemsQuery, [orderId]);
    
    for (const item of orderItems.rows) {
      await client.query(
        'UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2',
        [item.quantity, item.product_id]
      );
    }

    // Build update query - initiate refund if order was paid
    let updateQuery = `
      UPDATE orders 
      SET status = 'cancelled', 
          cancelled_at = NOW(),
          updated_at = NOW()
    `;
    
    const updateParams = [orderId];
    
    // If order was paid, initiate refund (fix: match vendor behavior)
    if (order.payment_status === 'completed') {
      updateQuery = `
        UPDATE orders 
        SET status = 'cancelled', 
            cancelled_at = NOW(),
            updated_at = NOW(),
            refund_status = 'pending',
            refund_amount = total_amount,
            refund_initiated_at = NOW(),
            refund_reason = $2
      `;
      updateParams.push(reason || 'Cancelled by customer');
    }
    
    updateQuery += ` WHERE id = $1 RETURNING *`;
    const updateResult = await client.query(updateQuery, updateParams);

    // Add to order status history (fix: previously ignored)
    try {
      await client.query(
        `INSERT INTO order_status_history (order_id, status, notes, changed_by)
         VALUES ($1, $2, $3, $4)`,
        [orderId, 'cancelled', reason || 'Cancelled by customer', userId]
      );
    } catch (historyError) {
      // Don't fail the cancellation if history insert fails (table might not exist)
      console.warn('Failed to insert order status history:', historyError.message);
    }

    await client.query('COMMIT');

    res.json({
      success: true,
      message: 'Order cancelled successfully',
      order: updateResult.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Cancel order error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cancel order'
    });
  } finally {
    client.release();
  }
});

/**
 * Track order by order number and email (public route)
 * POST /api/v1/orders/track
 */
router.post('/track', async (req, res) => {
  try {
    const { order_number, email } = req.body;

    if (!order_number || !email) {
      return res.status(400).json({
        success: false,
        message: 'Order number and email are required'
      });
    }

    // Get order with user email verification
    const orderQuery = `
      SELECT 
        o.*,
        p.email as user_email
      FROM orders o
      JOIN profiles p ON o.user_id = p.id
      WHERE o.order_number = $1 AND LOWER(p.email) = LOWER($2)
    `;

    const orderResult = await query(orderQuery, [order_number, email]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found. Please check your order number and email.'
      });
    }

    const order = orderResult.rows[0];

    // Get order items
    const itemsQuery = `
      SELECT 
        id,
        product_id,
        product_name,
        product_slug,
        product_image_url as product_image,
        quantity,
        mrp::numeric,
        sale_price::numeric,
        subtotal::numeric
      FROM order_items
      WHERE order_id = $1
      ORDER BY id
    `;

    const itemsResult = await query(itemsQuery, [order.id]);

    res.json({
      success: true,
      order: {
        ...order,
        total_amount: parseFloat(order.total_amount),
        subtotal: parseFloat(order.subtotal),
        discount_amount: parseFloat(order.discount_amount),
        shipping_charge: parseFloat(order.shipping_charge),
        items: itemsResult.rows
      }
    });
  } catch (error) {
    console.error('Track order error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to track order'
    });
  }
});

export default router;
