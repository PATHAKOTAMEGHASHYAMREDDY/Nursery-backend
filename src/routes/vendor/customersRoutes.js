import express from 'express';
import { query } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';

const router = express.Router();

/**
 * Get all customers for vendor
 * GET /api/v1/vendor/customers
 */
router.get('/', async (req, res) => {
  try {
    const { search, sortBy = 'recent' } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

    // Build search filter
    let searchFilter = '';
    const queryParams = [];
    let paramIndex = 1;

    if (search) {
      searchFilter = `AND (u.full_name ILIKE $${paramIndex} OR u.email ILIKE $${paramIndex} OR u.phone ILIKE $${paramIndex})`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    // Build sort
    let sortClause = '';
    switch (sortBy) {
      case 'name':
        sortClause = 'ORDER BY u.full_name ASC';
        break;
      case 'orders':
        sortClause = 'ORDER BY total_orders DESC';
        break;
      case 'spending':
        sortClause = 'ORDER BY total_spent DESC';
        break;
      default:
        sortClause = 'ORDER BY u.created_at DESC';
    }

    // Get customers with order stats
    const customersQuery = `
      SELECT 
        u.id,
        u.full_name as name,
        u.email,
        u.phone,
        u.created_at,
        COUNT(DISTINCT o.id) as total_orders,
        COALESCE(SUM(CASE WHEN o.payment_status = 'completed' AND o.status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) as total_spent,
        MAX(o.created_at) as last_order_date
      FROM profiles u
      LEFT JOIN orders o ON u.id = o.user_id
      WHERE u.role = 'customer'
      ${searchFilter}
      GROUP BY u.id, u.full_name, u.email, u.phone, u.created_at
      ${sortClause}
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    queryParams.push(limit, offset);

    // Get total count
    const countQuery = `
      SELECT COUNT(DISTINCT u.id) as total
      FROM profiles u
      WHERE u.role = 'customer'
      ${searchFilter}
    `;

    const countParams = search ? [queryParams[0]] : [];

    // Get stats
    const statsQuery = `
      SELECT 
        COUNT(DISTINCT u.id) as total_customers,
        COUNT(DISTINCT CASE WHEN u.created_at >= CURRENT_DATE - INTERVAL '30 days' THEN u.id END) as new_this_month,
        COUNT(DISTINCT CASE WHEN o.created_at >= CURRENT_DATE - INTERVAL '90 days' THEN u.id END) as active_customers,
        COUNT(DISTINCT o.id) as total_orders
      FROM profiles u
      LEFT JOIN orders o ON u.id = o.user_id
      WHERE u.role = 'customer'
    `;

    const [customersResult, countResult, statsResult] = await Promise.all([
      query(customersQuery, queryParams),
      query(countQuery, countParams),
      query(statsQuery, [])
    ]);

    const total = parseInt(countResult.rows[0].total);
    const pages = Math.ceil(total / limit);

    // Convert BigInt to number for total_spent
    const customers = customersResult.rows.map(customer => ({
      ...customer,
      total_orders: parseInt(customer.total_orders),
      total_spent: parseFloat(customer.total_spent)
    }));

    res.json({
      success: true,
      customers,
      stats: {
        total_customers: parseInt(statsResult.rows[0].total_customers),
        new_this_month: parseInt(statsResult.rows[0].new_this_month),
        active_customers: parseInt(statsResult.rows[0].active_customers),
        total_orders: parseInt(statsResult.rows[0].total_orders)
      },
      pagination: {
        page,
        limit,
        total,
        pages
      }
    });
  } catch (error) {
    console.error('Get customers error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customers'
    });
  }
});

export default router;
