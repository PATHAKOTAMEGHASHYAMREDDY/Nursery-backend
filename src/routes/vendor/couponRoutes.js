import express from 'express';
import { query } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';

const router = express.Router();

/** A date without a time means the whole day in India */
const toTimestamp = (value, endOfDay) => {
  if (!value) return null;
  const text = String(value).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T${endOfDay ? '23:59:59' : '00:00:00'}+05:30`)
    : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Empty means "not set" */
const optionalNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** Returns a message if the coupon is not valid */
const findCouponProblem = (coupon) => {
  if (!['percentage', 'fixed'].includes(coupon.discount_type)) {
    return 'Discount type must be percentage or fixed';
  }
  if (!(coupon.discount_value > 0)) return 'Discount value must be more than 0';
  if (coupon.discount_type === 'percentage' && coupon.discount_value > 100) {
    return 'Percentage discount cannot be more than 100';
  }
  if (!(coupon.min_order_value >= 0)) return 'Minimum order value must be 0 or more';
  if (coupon.max_discount !== null && !(coupon.max_discount > 0)) return 'Maximum discount must be more than 0';
  if (coupon.usage_limit !== null && !(Number.isInteger(coupon.usage_limit) && coupon.usage_limit > 0)) {
    return 'Usage limit must be a whole number, 1 or more';
  }
  if (!coupon.valid_from || !coupon.valid_to) return 'Valid from and valid to dates are required';
  if (coupon.valid_to <= coupon.valid_from) return 'Valid to date cannot be before the valid from date';
  return null;
};

/**
 * Get all coupons
 * GET /api/v1/vendor/coupons
 */
router.get('/', async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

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
      queryText += ` AND is_active = false`;
    } else if (status === 'expired') {
      queryText += ` AND valid_to < NOW()`;
    }

    queryText += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);

    // Count query
    let countQuery = 'SELECT COUNT(*) FROM coupons WHERE 1=1';
    if (status === 'active') {
      countQuery += ` AND is_active = true AND valid_to >= NOW()`;
    } else if (status === 'inactive') {
      countQuery += ` AND is_active = false`;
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
        page,
        limit,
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

    const coupon = {
      code: String(code).trim().toUpperCase(),
      description: description || null,
      discount_type,
      discount_value: Number(discount_value),
      min_order_value: optionalNumber(min_order_value) ?? 0,
      max_discount: optionalNumber(max_discount),
      usage_limit: optionalNumber(usage_limit),
      valid_from: toTimestamp(valid_from, false),
      valid_to: toTimestamp(valid_to, true),
      is_active: is_active !== undefined ? is_active : true
    };
    const problem = findCouponProblem(coupon);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }

    // Check if code already exists
    const existingQuery = 'SELECT id FROM coupons WHERE code = $1';
    const existing = await query(existingQuery, [coupon.code]);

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
      coupon.code,
      coupon.description,
      coupon.discount_type,
      coupon.discount_value,
      coupon.min_order_value,
      coupon.max_discount,
      coupon.usage_limit,
      coupon.valid_from,
      coupon.valid_to,
      coupon.is_active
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
    const existsQuery = 'SELECT * FROM coupons WHERE id = $1';
    const exists = await query(existsQuery, [id]);

    if (exists.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    // Fields that were sent are saved, also when they are empty. The rest stay as they are.
    const saved = exists.rows[0];
    const coupon = {
      code: code ? String(code).trim().toUpperCase() : saved.code,
      description: description !== undefined ? description || null : saved.description,
      discount_type: discount_type || saved.discount_type,
      discount_value: Number(discount_value || saved.discount_value),
      min_order_value: min_order_value !== undefined ? optionalNumber(min_order_value) ?? 0 : Number(saved.min_order_value || 0),
      max_discount: optionalNumber(max_discount !== undefined ? max_discount : saved.max_discount),
      usage_limit: optionalNumber(usage_limit !== undefined ? usage_limit : saved.usage_limit),
      valid_from: valid_from ? toTimestamp(valid_from, false) : saved.valid_from,
      valid_to: valid_to ? toTimestamp(valid_to, true) : saved.valid_to,
      is_active: is_active !== undefined ? is_active : saved.is_active
    };
    const problem = findCouponProblem(coupon);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }

    // Check if code is taken by another coupon
    if (code) {
      const codeQuery = 'SELECT id FROM coupons WHERE code = $1 AND id != $2';
      const codeCheck = await query(codeQuery, [coupon.code, id]);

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
        code = $1,
        description = $2,
        discount_type = $3,
        discount_value = $4,
        min_order_value = $5,
        max_discount = $6,
        usage_limit = $7,
        valid_from = $8,
        valid_to = $9,
        is_active = $10,
        updated_at = NOW()
      WHERE id = $11
      RETURNING *
    `;

    const result = await query(updateQuery, [
      coupon.code,
      coupon.description,
      coupon.discount_type,
      coupon.discount_value,
      coupon.min_order_value,
      coupon.max_discount,
      coupon.usage_limit,
      coupon.valid_from,
      coupon.valid_to,
      coupon.is_active,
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
