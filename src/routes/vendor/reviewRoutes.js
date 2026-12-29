import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get review statistics
 * GET /api/v1/vendor/reviews/stats
 */
router.get('/stats', async (req, res) => {
  try {
    const statsQuery = `
      SELECT 
        COUNT(*) as total_reviews,
        COUNT(CASE WHEN is_approved = false THEN 1 END) as pending_reviews,
        COUNT(CASE WHEN is_approved = true AND is_visible = true THEN 1 END) as approved_reviews,
        COUNT(CASE WHEN is_visible = false THEN 1 END) as hidden_reviews,
        AVG(rating) as average_rating,
        COUNT(CASE WHEN rating = 5 THEN 1 END) as five_star,
        COUNT(CASE WHEN rating = 4 THEN 1 END) as four_star,
        COUNT(CASE WHEN rating = 3 THEN 1 END) as three_star,
        COUNT(CASE WHEN rating = 2 THEN 1 END) as two_star,
        COUNT(CASE WHEN rating = 1 THEN 1 END) as one_star
      FROM reviews r
      JOIN products p ON r.product_id = p.id
    `;

    const result = await query(statsQuery);

    res.json({
      success: true,
      stats: result.rows[0]
    });
  } catch (error) {
    console.error('Get review stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch review statistics'
    });
  }
});

/**
 * Get all reviews for vendor
 * GET /api/v1/vendor/reviews
 */
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, rating, product } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT 
        r.*,
        p.name as product_name,
        p.slug as product_slug,
        pr.full_name as user_name,
        pr.email as user_email,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as product_image
      FROM reviews r
      JOIN products p ON r.product_id = p.id
      LEFT JOIN profiles pr ON r.user_id = pr.id
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    if (status === 'pending') {
      queryText += ` AND r.is_approved = false`;
    } else if (status === 'approved') {
      queryText += ` AND r.is_approved = true AND r.is_visible = true`;
    } else if (status === 'hidden') {
      queryText += ` AND r.is_visible = false`;
    }

    if (rating) {
      queryText += ` AND r.rating = $${paramIndex}`;
      queryParams.push(parseInt(rating));
      paramIndex++;
    }

    if (product) {
      queryText += ` AND p.id = $${paramIndex}`;
      queryParams.push(product);
      paramIndex++;
    }

    queryText += ` ORDER BY r.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Count query
    let countQuery = `
      SELECT COUNT(*) FROM reviews r
      JOIN products p ON r.product_id = p.id
      WHERE 1=1
    `;

    const countParams = [];
    let countParamIndex = 1;

    if (status === 'pending') {
      countQuery += ` AND r.is_approved = false`;
    } else if (status === 'approved') {
      countQuery += ` AND r.is_approved = true AND r.is_visible = true`;
    } else if (status === 'hidden') {
      countQuery += ` AND r.is_visible = false`;
    }

    if (rating) {
      countQuery += ` AND r.rating = $${countParamIndex}`;
      countParams.push(parseInt(rating));
      countParamIndex++;
    }

    if (product) {
      countQuery += ` AND p.id = $${countParamIndex}`;
      countParams.push(product);
    }

    const [reviewsResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams)
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      reviews: reviewsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: totalPages
      }
    });
  } catch (error) {
    console.error('Get vendor reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reviews'
    });
  }
});

/**
 * Approve a review
 * PUT /api/v1/vendor/reviews/:id/approve
 */
router.put('/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;

    const updateQuery = `
      UPDATE reviews
      SET is_approved = true, is_visible = true, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `;

    const result = await query(updateQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    res.json({
      success: true,
      message: 'Review approved successfully',
      review: result.rows[0]
    });
  } catch (error) {
    console.error('Approve review error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to approve review'
    });
  }
});

/**
 * Hide/Show a review
 * PUT /api/v1/vendor/reviews/:id/visibility
 */
router.put('/:id/visibility', async (req, res) => {
  try {
    const { id } = req.params;
    const { is_visible } = req.body;

    if (is_visible === undefined) {
      return res.status(400).json({
        success: false,
        message: 'is_visible field is required'
      });
    }

    const updateQuery = `
      UPDATE reviews
      SET is_visible = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;

    const result = await query(updateQuery, [is_visible, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    res.json({
      success: true,
      message: `Review ${is_visible ? 'shown' : 'hidden'} successfully`,
      review: result.rows[0]
    });
  } catch (error) {
    console.error('Update review visibility error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update review visibility'
    });
  }
});

/**
 * Delete a review
 * DELETE /api/v1/vendor/reviews/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const deleteQuery = 'DELETE FROM reviews WHERE id = $1 RETURNING *';
    const result = await query(deleteQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    res.json({
      success: true,
      message: 'Review deleted successfully'
    });
  } catch (error) {
    console.error('Delete review error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete review'
    });
  }
});

export default router;
