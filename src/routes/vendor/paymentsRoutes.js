import express from 'express';
import { query } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';

const router = express.Router();

/**
 * Get all payments for vendor
 * GET /api/v1/vendor/payments
 */
router.get('/', async (req, res) => {
  try {
    const { status, dateRange } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

    // Build date filter (use alias 'o' to match main query)
    let dateFilter = '';
    const queryParams = [];
    let paramIndex = 1;

    if (dateRange && dateRange !== 'all') {
      switch (dateRange) {
        case 'today':
          dateFilter = `AND o.created_at >= CURRENT_DATE`;
          break;
        case 'week':
          dateFilter = `AND o.created_at >= CURRENT_DATE - INTERVAL '7 days'`;
          break;
        case 'month':
          dateFilter = `AND o.created_at >= CURRENT_DATE - INTERVAL '30 days'`;
          break;
        case 'year':
          dateFilter = `AND o.created_at >= CURRENT_DATE - INTERVAL '365 days'`;
          break;
      }
    }

    // Build status filter (use alias 'o' to match main query)
    let statusFilter = '';
    if (status && status !== 'all') {
      statusFilter = `AND o.payment_status = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }

    // Get payments from orders table
    const paymentsQuery = `
      SELECT 
        o.id,
        COALESCE(p.razorpay_payment_id, 'N/A') as transaction_id,
        o.total_amount as amount,
        o.payment_status as status,
        COALESCE(o.payment_method, 'razorpay') as payment_method,
        o.created_at,
        o.order_number,
        COALESCE(u.full_name, 'Guest') as customer_name,
        u.email as customer_email
      FROM orders o
      LEFT JOIN payments p ON o.id = p.order_id
      LEFT JOIN profiles u ON o.user_id = u.id
      WHERE 1=1
      ${dateFilter}
      ${statusFilter}
      ORDER BY o.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    queryParams.push(limit, offset);

    // Get total count (fix: add alias 'o' to match dateFilter/statusFilter)
    const countQuery = `
      SELECT COUNT(*) as total
      FROM orders o
      WHERE 1=1
      ${dateFilter}
      ${statusFilter}
    `;

    const countParams = statusFilter ? [queryParams[0]] : [];

    // Get stats (fix: add alias 'o' to match dateFilter)
    const statsQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN o.payment_status = 'completed' AND o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) as total_revenue,
        COALESCE(SUM(CASE WHEN o.payment_status = 'pending' AND o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) as pending_amount,
        COUNT(CASE WHEN o.payment_status = 'completed' THEN 1 END) as completed_transactions,
        COUNT(CASE WHEN o.payment_status = 'failed' THEN 1 END) as failed_transactions
      FROM orders o
      WHERE 1=1
      ${dateFilter}
    `;

    const [paymentsResult, countResult, statsResult] = await Promise.all([
      query(paymentsQuery, queryParams),
      query(countQuery, countParams),
      query(statsQuery, [])
    ]);

    const total = parseInt(countResult.rows[0].total);
    const pages = Math.ceil(total / limit);

    res.json({
      success: true,
      payments: paymentsResult.rows,
      stats: {
        total_revenue: parseFloat(statsResult.rows[0].total_revenue),
        pending_amount: parseFloat(statsResult.rows[0].pending_amount),
        completed_transactions: parseInt(statsResult.rows[0].completed_transactions),
        failed_transactions: parseInt(statsResult.rows[0].failed_transactions)
      },
      pagination: {
        page,
        limit,
        total,
        pages
      }
    });
  } catch (error) {
    console.error('Get payments error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch payments',
    });
  }
});

export default router;
