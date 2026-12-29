import express from 'express';
import { query, transaction } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';
import { addStatusHistory, recordStockChanges, releaseOrder } from '../../utils/orderHelpers.js';
import { withTaxAmount } from '../../utils/pricing.js';

const router = express.Router();

const ORDER_STATUSES = ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'];

/**
 * What the vendor can change each status to.
 * Online orders are sent only after payment. Cash on delivery orders are paid at the door.
 */
const allowedStatuses = (order) => {
  const isCOD = order.payment_method === 'cod';
  const next = {
    pending: isCOD ? ['confirmed', 'shipped', 'cancelled'] : ['cancelled'],
    confirmed: isCOD ? ['shipped', 'delivered', 'cancelled'] : ['cancelled'],
    paid: ['shipped', 'delivered', 'cancelled'],
    shipped: ['delivered', 'cancelled'],
    delivered: [],
    cancelled: [],
  };
  return next[order.status] || [];
};

/** An error with a message for the vendor */
const requestError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const sendError = (res, error, fallbackMessage) => {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  console.error(`${fallbackMessage}:`, error);
  return res.status(500).json({ success: false, message: fallbackMessage });
};

const parseDeliveryDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw requestError(400, 'Expected delivery date is not valid');
  return date;
};

/** Read the order and lock it, so two requests cannot change it at the same time */
const lockOrder = async (client, id) => {
  const result = await client.query('SELECT * FROM orders WHERE id::text = $1 FOR UPDATE', [id]);
  if (result.rows.length === 0) throw requestError(404, 'Order not found');
  return result.rows[0];
};

/**
 * Get all orders for vendor with filters
 * GET /api/v1/vendor/orders
 */
router.get('/', async (req, res) => {
  try {
    const { status, payment_status, search } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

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
    queryParams.push(limit, offset);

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
        page,
        limit,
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
        COALESCE(p.full_name, v.full_name) as changed_by_name
      FROM order_status_history h
      LEFT JOIN profiles p ON h.changed_by = p.id
      LEFT JOIN vendor_profile v ON h.changed_by = v.id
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

    const order = withTaxAmount(orderResult.rows[0]);
    order.allowed_statuses = allowedStatuses(order);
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
    const { status, notes } = req.body;

    if (!ORDER_STATUSES.includes(status)) {
      throw requestError(400, 'Invalid status. Valid statuses are: ' + ORDER_STATUSES.join(', '));
    }
    const deliveryDate = parseDeliveryDate(req.body.expected_delivery_date);

    let stockChanges = [];

    // Everything is saved together, or nothing is
    const updated = await transaction(async (client) => {
      const order = await lockOrder(client, id);
      const allowed = allowedStatuses(order);

      if (!allowed.includes(status)) {
        throw requestError(
          400,
          `Cannot change status from ${order.status} to ${status}. Valid transitions: ${allowed.join(', ') || 'none'}`
        );
      }

      const changes = ['status = $1', 'updated_at = NOW()'];
      const params = [status];
      const set = (column, value) => {
        params.push(value);
        changes.push(`${column} = $${params.length}`);
      };

      if (status === 'confirmed') {
        changes.push('confirmed_at = NOW()');
      } else if (status === 'shipped') {
        changes.push('shipped_at = NOW()');
        if (deliveryDate) set('expected_delivery_date', deliveryDate);
      } else if (status === 'delivered') {
        changes.push('delivered_at = NOW()');
        // Cash is collected at the door
        if (order.payment_method === 'cod' && order.payment_status === 'pending') {
          changes.push(`payment_status = 'completed'`, 'payment_completed_at = NOW()');
        }
      } else if (status === 'cancelled') {
        changes.push('cancelled_at = NOW()');
        // If order was paid, initiate refund
        if (order.payment_status === 'completed') {
          changes.push(`refund_status = 'pending'`, 'refund_amount = total_amount', 'refund_initiated_at = NOW()');
          if (notes) set('refund_reason', notes);
        }
        stockChanges = await releaseOrder(client, order.id);
      }

      params.push(order.id);
      const result = await client.query(
        `UPDATE orders SET ${changes.join(', ')} WHERE id = $${params.length} RETURNING *`,
        params
      );

      await addStatusHistory(
        client,
        order.id,
        status,
        notes || `Status changed from ${order.status} to ${status}`,
        req.user?.id || null
      );

      return result.rows[0];
    });

    res.json({
      success: true,
      message: 'Order status updated successfully',
      order: { ...withTaxAmount(updated), allowed_statuses: allowedStatuses(updated) }
    });

    recordStockChanges(stockChanges, req.user?.id || null);
  } catch (error) {
    sendError(res, error, 'Failed to update order status');
  }
});

/**
 * Save courier details. Marks the order as shipped the first time,
 * and only corrects the details if it is already shipped.
 * PUT /api/v1/vendor/orders/:id/shipping
 */
router.put('/:id/shipping', async (req, res) => {
  try {
    const { id } = req.params;
    const courierName = String(req.body.courier_name || '').trim();
    const trackingNumber = String(req.body.tracking_number || '').trim();

    if (!courierName || !trackingNumber) {
      throw requestError(400, 'Courier name and tracking number are required');
    }
    const deliveryDate = parseDeliveryDate(req.body.expected_delivery_date);

    const { updated, isCorrection } = await transaction(async (client) => {
      const order = await lockOrder(client, id);
      const isCorrection = order.status === 'shipped';

      if (!isCorrection && !allowedStatuses(order).includes('shipped')) {
        throw requestError(
          400,
          `Cannot ship order in '${order.status}' status.${order.payment_method === 'cod' ? '' : " Order must be in 'paid' status."}`
        );
      }

      const result = await client.query(
        `UPDATE orders
         SET courier_name = $1,
             tracking_number = $2,
             expected_delivery_date = COALESCE($3, expected_delivery_date),
             status = 'shipped',
             shipped_at = COALESCE(shipped_at, NOW()),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [courierName, trackingNumber, deliveryDate, order.id]
      );

      const expected = deliveryDate
        ? `. Expected delivery: ${deliveryDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`
        : '';
      await addStatusHistory(
        client,
        order.id,
        'shipped',
        `${isCorrection ? 'Shipping details updated:' : 'Order shipped via'} ${courierName}. Tracking: ${trackingNumber}${expected}`,
        req.user?.id || null
      );

      return { updated: result.rows[0], isCorrection };
    });

    res.json({
      success: true,
      message: isCorrection ? 'Shipping details updated successfully' : 'Order marked as shipped successfully',
      order: { ...withTaxAmount(updated), allowed_statuses: allowedStatuses(updated) }
    });
  } catch (error) {
    sendError(res, error, 'Failed to update shipping info');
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
    });
  }
});

export default router;
