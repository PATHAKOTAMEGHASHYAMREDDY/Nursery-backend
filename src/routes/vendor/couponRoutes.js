import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get all coupons
 * GET /api/v1/vendor/coupons
 */
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT *
      FROM coupons
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    if (status === 'active') {
      queryText += ` AND is_active = true AND valid_to >= NOW()`;
    } else if (status === 'inactive') {
      queryText += ` AND (is_active = false OR valid_to < NOW())`;
    } else if (status === 'expired') {
      queryText += ` AND valid_to < NOW()`;
    }

    queryText += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Count query
    let countQuery = 'SELECT COUNT(*) FROM coupons WHERE 1=1';
    if (status === 'active') {
      countQuery += ` AND is_active = true AND valid_to >= NOW()`;
    } else if (status === 'inactive') {
      countQuery += ` AND (is_active = false OR valid_to < NOW())`;
    } else if (status === 'expired') {
      countQuery += ` AND valid_to < NOW()`;
    }

    const [couponsResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery)
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      coupons: couponsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: totalPages
      }
    });
  } catch (error) {
    console.error('Get coupons error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupons'
    });
  }
});

/**
 * Get single coupon
 * GET /api/v1/vendor/coupons/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const couponQuery = 'SELECT * FROM coupons WHERE id = $1';
    const result = await query(couponQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    res.json({
      success: true,
      coupon: result.rows[0]
    });
  } catch (error) {
    console.error('Get coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupon'
    });
  }
});

/**
 * Create new coupon
 * POST /api/v1/vendor/coupons
 */
router.post('/', async (req, res) => {
  try {
    const {
      code,
      description,
      discount_type,
      discount_value,
      min_order_value,
      max_discount,
      usage_limit,
      valid_from,
      valid_to,
      is_active
    } = req.body;

    // Validate required fields
    if (!code || !discount_type || !discount_value || !valid_from || !valid_to) {
      return res.status(400).json({
        success: false,
        message: 'Code, discount type, value, and validity dates are required'
      });
    }

    // Check if code already exists
    const existingQuery = 'SELECT id FROM coupons WHERE code = $1';
    const existing = await query(existingQuery, [code.toUpperCase()]);

    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code already exists'
      });
    }

    const insertQuery = `
      INSERT INTO coupons (
        code, description, discount_type, discount_value,
        min_order_value, max_discount, usage_limit,
        valid_from, valid_to, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;

    const result = await query(insertQuery, [
      code.toUpperCase(),
      description || null,
      discount_type,
      discount_value,
      min_order_value || 0,
      max_discount || null,
      usage_limit || null,
      valid_from,
      valid_to,
      is_active !== undefined ? is_active : true
    ]);

    res.status(201).json({
      success: true,
      message: 'Coupon created successfully',
      coupon: result.rows[0]
    });
  } catch (error) {
    console.error('Create coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create coupon'
    });
  }
});

/**
 * Update coupon
 * PUT /api/v1/vendor/coupons/:id
 */
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      code,
      description,
      discount_type,
      discount_value,
      min_order_value,
      max_discount,
      usage_limit,
      valid_from,
      valid_to,
      is_active
    } = req.body;

    // Check if coupon exists
    const existsQuery = 'SELECT id FROM coupons WHERE id = $1';
    const exists = await query(existsQuery, [id]);

    if (exists.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    // Check if code is taken by another coupon
    if (code) {
      const codeQuery = 'SELECT id FROM coupons WHERE code = $1 AND id != $2';
      const codeCheck = await query(codeQuery, [code.toUpperCase(), id]);

      if (codeCheck.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Coupon code already in use'
        });
      }
    }

    const updateQuery = `
      UPDATE coupons
      SET 
        code = COALESCE($1, code),
        description = COALESCE($2, description),
        discount_type = COALESCE($3, discount_type),
        discount_value = COALESCE($4, discount_value),
        min_order_value = COALESCE($5, min_order_value),
        max_discount = COALESCE($6, max_discount),
        usage_limit = COALESCE($7, usage_limit),
        valid_from = COALESCE($8, valid_from),
        valid_to = COALESCE($9, valid_to),
        is_active = COALESCE($10, is_active),
        updated_at = NOW()
      WHERE id = $11
      RETURNING *
    `;

    const result = await query(updateQuery, [
      code ? code.toUpperCase() : null,
      description || null,
      discount_type || null,
      discount_value || null,
      min_order_value !== undefined ? min_order_value : null,
      max_discount || null,
      usage_limit || null,
      valid_from || null,
      valid_to || null,
      is_active !== undefined ? is_active : null,
      id
    ]);

    res.json({
      success: true,
      message: 'Coupon updated successfully',
      coupon: result.rows[0]
    });
  } catch (error) {
    console.error('Update coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update coupon'
    });
  }
});

/**
 * Delete coupon
 * DELETE /api/v1/vendor/coupons/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const deleteQuery = 'DELETE FROM coupons WHERE id = $1 RETURNING *';
    const result = await query(deleteQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    res.json({
      success: true,
      message: 'Coupon deleted successfully'
    });
  } catch (error) {
    console.error('Delete coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete coupon'
    });
  }
});

export default router;
