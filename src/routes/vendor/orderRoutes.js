import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get all orders for vendor with filters
 * GET /api/v1/vendor/orders
 */
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, payment_status, search } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT 
        o.*,
        p.full_name as customer_name,
        p.email as customer_email,
        (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count,
        (SELECT SUM(quantity) FROM order_items WHERE order_id = o.id) as total_items
      FROM orders o
      LEFT JOIN profiles p ON o.user_id = p.id
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    if (status) {
      queryText += ` AND o.status = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }

    if (payment_status) {
      queryText += ` AND o.payment_status = $${paramIndex}`;
      queryParams.push(payment_status);
      paramIndex++;
    }

    if (search) {
      queryText += ` AND (o.order_number ILIKE $${paramIndex} OR o.shipping_name ILIKE $${paramIndex} OR o.shipping_phone ILIKE $${paramIndex})`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    queryText += ` ORDER BY o.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Count query
    let countQuery = 'SELECT COUNT(*) FROM orders o WHERE 1=1';
    const countParams = [];
    let countParamIndex = 1;

    if (status) {
      countQuery += ` AND o.status = $${countParamIndex}`;
      countParams.push(status);
      countParamIndex++;
    }

    if (payment_status) {
      countQuery += ` AND o.payment_status = $${countParamIndex}`;
      countParams.push(payment_status);
      countParamIndex++;
    }

    if (search) {
      countQuery += ` AND (o.order_number ILIKE $${countParamIndex} OR o.shipping_name ILIKE $${countParamIndex} OR o.shipping_phone ILIKE $${countParamIndex})`;
      countParams.push(`%${search}%`);
    }

    const [ordersResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams)
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      orders: ordersResult.rows,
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
      message: 'Failed to fetch orders'
    });
  }
});

/**
 * Get single order details
 * GET /api/v1/vendor/orders/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const orderQuery = `
      SELECT 
        o.*,
        p.full_name as customer_name,
        p.email as customer_email,
        p.phone as customer_phone
      FROM orders o
      LEFT JOIN profiles p ON o.user_id = p.id
      WHERE o.id = $1
    `;

    const itemsQuery = `
      SELECT 
        oi.*,
        oi.product_image_url as product_image
      FROM order_items oi
      WHERE oi.order_id = $1
      ORDER BY oi.created_at
    `;

    const historyQuery = `
      SELECT 
        h.*,
        p.full_name as changed_by_name
      FROM order_status_history h
      LEFT JOIN profiles p ON h.changed_by = p.id
      WHERE h.order_id = $1
      ORDER BY h.created_at DESC
    `;

    const [orderResult, itemsResult, historyResult] = await Promise.all([
      query(orderQuery, [id]),
      query(itemsQuery, [id]),
      query(historyQuery, [id])
    ]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const order = orderResult.rows[0];
    order.items = itemsResult.rows;
    order.status_history = historyResult.rows;

    res.json({
      success: true,
      order
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order'
    });
  }
});

/**
 * Update order status
 * PUT /api/v1/vendor/orders/:id/status
 */
router.put('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes, expected_delivery_date } = req.body;

    console.log('Update order status request:', { id, status, notes, expected_delivery_date });

    // Define valid statuses and allowed transitions
    const validStatuses = ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'];
    
    // Vendor can only update to 'shipped' and 'delivered' statuses
    const vendorAllowedStatuses = ['shipped', 'delivered', 'cancelled'];
    
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status. Valid statuses are: ' + validStatuses.join(', ')
      });
    }

    if (!vendorAllowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Vendors can only update status to: shipped, delivered, or cancelled'
      });
    }

    // Check if order exists (use FOR UPDATE to prevent concurrent modifications)
    const orderCheck = await query('SELECT id, status FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (orderCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const currentStatus = orderCheck.rows[0].status;
    console.log('Current order status:', currentStatus);

    // Validate status transitions
    const validTransitions = {
      'pending': ['confirmed', 'cancelled'],
      'confirmed': ['paid', 'cancelled'],
      'paid': ['shipped', 'delivered', 'cancelled'], // Allow direct delivery
      'shipped': ['delivered', 'cancelled'],
      'delivered': [], // Can't change from delivered
      'cancelled': []  // Can't change from cancelled
    };

    if (validTransitions[currentStatus] && !validTransitions[currentStatus].includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change status from ${currentStatus} to ${status}. Valid transitions: ${validTransitions[currentStatus].join(', ') || 'none'}`
      });
    }

    // Build update query based on status
    let updateQuery = `UPDATE orders SET status = $1, updated_at = NOW()`;
    const updateParams = [status];
    let paramIndex = 2;

    // Add timestamp updates based on status
    if (status === 'shipped') {
      updateQuery += `, shipped_at = NOW()`;
      
      // If expected_delivery_date is provided, update it
      if (expected_delivery_date) {
        updateQuery += `, expected_delivery_date = $${paramIndex}`;
        updateParams.push(expected_delivery_date);
        paramIndex++;
      }
    } else if (status === 'delivered') {
      updateQuery += `, delivered_at = NOW()`;
    } else if (status === 'cancelled') {
      updateQuery += `, cancelled_at = NOW()`;
      
      // If order was paid, initiate refund
      const orderData = await query('SELECT * FROM orders WHERE id = $1', [id]);
      if (orderData.rows.length > 0 && orderData.rows[0].payment_status === 'completed') {
        updateQuery += `, refund_status = 'pending', refund_amount = total_amount, refund_initiated_at = NOW()`;
        if (notes) {
          updateQuery += `, refund_reason = $${paramIndex}`;
          updateParams.push(notes);
          paramIndex++;
        }
      }

      // SECURITY FIX: Restore stock when order is cancelled
      const orderItemsQuery = `SELECT product_id, quantity FROM order_items WHERE order_id = $1`;
      const orderItems = await query(orderItemsQuery, [id]);
      
      for (const item of orderItems.rows) {
        await query(
          'UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2',
          [item.quantity, item.product_id]
        );
      }
    }

    updateQuery += ` WHERE id = $${paramIndex} RETURNING *`;
    updateParams.push(id);

    console.log('Update query:', updateQuery);
    console.log('Update params:', updateParams);

    const result = await query(updateQuery, updateParams);

    // Add to status history
    const historyQuery = `
      INSERT INTO order_status_history (order_id, status, notes, changed_by)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `;

    const historyNotes = notes || `Status changed from ${currentStatus} to ${status}`;
    await query(historyQuery, [id, status, historyNotes, req.user?.id || null]);

    res.json({
      success: true,
      message: 'Order status updated successfully',
      order: result.rows[0]
    });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update order status',
      error: error.message,
      detail: error.detail
    });
  }
});

/**
 * Update shipping info and mark as shipped
 * PUT /api/v1/vendor/orders/:id/shipping
 */
router.put('/:id/shipping', async (req, res) => {
  try {
    const { id } = req.params;
    const { courier_name, tracking_number, expected_delivery_date } = req.body;

    if (!courier_name || !tracking_number) {
      return res.status(400).json({
        success: false,
        message: 'Courier name and tracking number are required'
      });
    }

    // Check if order exists and is in 'paid' status
    const orderCheck = await query('SELECT id, status FROM orders WHERE id = $1', [id]);
    if (orderCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const currentStatus = orderCheck.rows[0].status;

    if (currentStatus !== 'paid') {
      return res.status(400).json({
        success: false,
        message: `Cannot ship order in '${currentStatus}' status. Order must be in 'paid' status.`
      });
    }

    // Update shipping info and mark as shipped
    const updateQuery = `
      UPDATE orders
      SET 
        courier_name = $1,
        tracking_number = $2,
        expected_delivery_date = $3,
        status = 'shipped',
        shipped_at = NOW(),
        updated_at = NOW()
      WHERE id = $4
      RETURNING *
    `;

    const result = await query(updateQuery, [
      courier_name, 
      tracking_number, 
      expected_delivery_date || null,
      id
    ]);

    // Add to status history
    const historyQuery = `
      INSERT INTO order_status_history (order_id, status, notes, changed_by)
      VALUES ($1, $2, $3, $4)
    `;

    const notes = `Order shipped via ${courier_name}. Tracking: ${tracking_number}${expected_delivery_date ? `. Expected delivery: ${new Date(expected_delivery_date).toLocaleDateString()}` : ''}`;
    
    await query(historyQuery, [
      id,
      'shipped',
      notes,
      req.user?.id || null
    ]);

    res.json({
      success: true,
      message: 'Order marked as shipped successfully',
      order: result.rows[0]
    });
  } catch (error) {
    console.error('Update shipping info error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update shipping info'
    });
  }
});

/**
 * Mark refund as completed
 * PUT /api/v1/vendor/orders/:id/refund-complete
 */
router.put('/:id/refund-complete', async (req, res) => {
  try {
    const { id } = req.params;
    const { refund_notes } = req.body;

    // Update refund status
    const result = await query(`
      UPDATE orders 
      SET refund_status = 'completed',
          refund_completed_at = NOW(),
          refund_notes = $1,
          updated_at = NOW()
      WHERE id = $2 AND refund_status = 'pending'
      RETURNING *
    `, [refund_notes || 'Refund processed', id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or refund already completed'
      });
    }

    res.json({
      success: true,
      message: 'Refund marked as completed',
      order: result.rows[0]
    });
  } catch (error) {
    console.error('Complete refund error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete refund',
      error: error.message
    });
  }
});

export default router;
