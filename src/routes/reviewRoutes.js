import express from 'express';
import { query } from '../config/database.js';
import { authenticate } from '../middlewares/auth.js';
import { notifyNewReview } from '../utils/notifications.js';

const router = express.Router();

/**
 * Get reviews for a product (public)
 * GET /api/v1/reviews/product/:productId
 */
router.get('/product/:productId', async (req, res) => {
  try {
    const { productId } = req.params;
    const { page = 1, limit = 10, rating } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT 
        r.id,
        r.rating,
        r.title,
        r.comment,
        r.created_at,
        pr.full_name as user_name,
        SUBSTRING(pr.email, 1, 1) || '***@' || SPLIT_PART(pr.email, '@', 2) as user_email_masked
      FROM reviews r
      LEFT JOIN profiles pr ON r.user_id = pr.id
      WHERE r.product_id = $1 
        AND r.is_approved = true 
        AND r.is_visible = true
    `;

    const queryParams = [productId];
    let paramIndex = 2;

    if (rating) {
      queryText += ` AND r.rating = $${paramIndex}`;
      queryParams.push(parseInt(rating));
      paramIndex++;
    }

    queryText += ` ORDER BY r.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Count query
    let countQuery = `
      SELECT COUNT(*) FROM reviews 
      WHERE product_id = $1 
        AND is_approved = true 
        AND is_visible = true
    `;
    const countParams = [productId];
    if (rating) {
      countQuery += ` AND rating = $2`;
      countParams.push(parseInt(rating));
    }

    // Stats query
    const statsQuery = `
      SELECT 
        COUNT(*) as total_reviews,
        AVG(rating) as average_rating,
        COUNT(CASE WHEN rating = 5 THEN 1 END) as five_star,
        COUNT(CASE WHEN rating = 4 THEN 1 END) as four_star,
        COUNT(CASE WHEN rating = 3 THEN 1 END) as three_star,
        COUNT(CASE WHEN rating = 2 THEN 1 END) as two_star,
        COUNT(CASE WHEN rating = 1 THEN 1 END) as one_star
      FROM reviews
      WHERE product_id = $1 
        AND is_approved = true 
        AND is_visible = true
    `;

    const [reviewsResult, countResult, statsResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams),
      query(statsQuery, [productId])
    ]);

    const total = parseInt(countResult.rows[0].count);
    const pages = Math.ceil(total / limit);

    res.json({
      success: true,
      reviews: reviewsResult.rows,
      stats: {
        total_reviews: parseInt(statsResult.rows[0].total_reviews),
        average_rating: parseFloat(statsResult.rows[0].average_rating) || 0,
        rating_distribution: {
          5: parseInt(statsResult.rows[0].five_star),
          4: parseInt(statsResult.rows[0].four_star),
          3: parseInt(statsResult.rows[0].three_star),
          2: parseInt(statsResult.rows[0].two_star),
          1: parseInt(statsResult.rows[0].one_star)
        }
      },
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages
      }
    });
  } catch (error) {
    console.error('Get product reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reviews'
    });
  }
});

/**
 * Get user's own reviews (requires auth)
 * GET /api/v1/reviews/my-reviews
 */
router.get('/my-reviews', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    const reviewsQuery = `
      SELECT 
        r.*,
        p.name as product_name,
        p.slug as product_slug,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as product_image
      FROM reviews r
      JOIN products p ON r.product_id = p.id
      WHERE r.user_id = $1
      ORDER BY r.created_at DESC
      LIMIT $2 OFFSET $3
    `;

    const countQuery = `
      SELECT COUNT(*) FROM reviews WHERE user_id = $1
    `;

    const [reviewsResult, countResult] = await Promise.all([
      query(reviewsQuery, [userId, parseInt(limit), offset]),
      query(countQuery, [userId])
    ]);

    const total = parseInt(countResult.rows[0].count);
    const pages = Math.ceil(total / limit);

    res.json({
      success: true,
      reviews: reviewsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages
      }
    });
  } catch (error) {
    console.error('Get my reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch your reviews'
    });
  }
});

/**
 * Check if user can review a product (requires auth)
 * GET /api/v1/reviews/can-review/:productId
 */
router.get('/can-review/:productId', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.params;

    // Check if user has purchased this product
    const purchaseQuery = `
      SELECT COUNT(*) as count
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      WHERE o.user_id = $1 
        AND oi.product_id = $2
        AND o.payment_status = 'completed'
    `;

    // Check if user has already reviewed this product
    const reviewQuery = `
      SELECT COUNT(*) as count
      FROM reviews
      WHERE user_id = $1 AND product_id = $2
    `;

    const [purchaseResult, reviewResult] = await Promise.all([
      query(purchaseQuery, [userId, productId]),
      query(reviewQuery, [userId, productId])
    ]);

    const hasPurchased = parseInt(purchaseResult.rows[0].count) > 0;
    const hasReviewed = parseInt(reviewResult.rows[0].count) > 0;

    res.json({
      success: true,
      can_review: hasPurchased && !hasReviewed,
      has_purchased: hasPurchased,
      has_reviewed: hasReviewed
    });
  } catch (error) {
    console.error('Check can review error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check review eligibility'
    });
  }
});

/**
 * Create a review (requires auth)
 * POST /api/v1/reviews
 */
router.post('/', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { product_id, rating, title, comment } = req.body;

    // Validate required fields
    if (!product_id || !rating) {
      return res.status(400).json({
        success: false,
        message: 'Product ID and rating are required'
      });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: 'Rating must be between 1 and 5'
      });
    }

    // Check if user has purchased this product
    const purchaseQuery = `
      SELECT COUNT(*) as count
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      WHERE o.user_id = $1 
        AND oi.product_id = $2
        AND o.payment_status = 'completed'
    `;

    const purchaseResult = await query(purchaseQuery, [userId, product_id]);

    if (parseInt(purchaseResult.rows[0].count) === 0) {
      return res.status(403).json({
        success: false,
        message: 'You can only review products you have purchased'
      });
    }

    // Check if user has already reviewed this product
    const existingQuery = `
      SELECT id FROM reviews WHERE user_id = $1 AND product_id = $2
    `;

    const existing = await query(existingQuery, [userId, product_id]);

    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already reviewed this product'
      });
    }

    // Insert review
    const insertQuery = `
      INSERT INTO reviews (user_id, product_id, rating, title, comment, is_approved, is_visible)
      VALUES ($1, $2, $3, $4, $5, false, true)
      RETURNING *
    `;

    const result = await query(insertQuery, [
      userId,
      product_id,
      rating,
      title || null,
      comment || null
    ]);

    // ⭐ Create notification for vendor after successful review creation
    console.log(`🔔 Attempting to create notification for review on product ${product_id}`);
    try {
      await notifyNewReview(result.rows[0].id, product_id, rating);
    } catch (notifError) {
      // Don't fail the review if notification fails
      console.error('Failed to create review notification:', notifError);
    }

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully. It will be visible after approval.',
      review: result.rows[0]
    });
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit review'
    });
  }
});

/**
 * Update user's own review (requires auth)
 * PUT /api/v1/reviews/:id
 */
router.put('/:id', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { rating, title, comment } = req.body;

    // Check if review exists and belongs to user
    const checkQuery = `
      SELECT * FROM reviews WHERE id = $1 AND user_id = $2
    `;

    const checkResult = await query(checkQuery, [id, userId]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Review not found or you do not have permission to edit it'
      });
    }

    // Update review (reset approval)
    const updateQuery = `
      UPDATE reviews
      SET 
        rating = COALESCE($1, rating),
        title = COALESCE($2, title),
        comment = COALESCE($3, comment),
        is_approved = false,
        updated_at = NOW()
      WHERE id = $4 AND user_id = $5
      RETURNING *
    `;

    const result = await query(updateQuery, [
      rating || null,
      title || null,
      comment || null,
      id,
      userId
    ]);

    res.json({
      success: true,
      message: 'Review updated successfully. It will be visible after re-approval.',
      review: result.rows[0]
    });
  } catch (error) {
    console.error('Update review error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update review'
    });
  }
});

/**
 * Delete user's own review (requires auth)
 * DELETE /api/v1/reviews/:id
 */
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const deleteQuery = `
      DELETE FROM reviews 
      WHERE id = $1 AND user_id = $2
      RETURNING *
    `;

    const result = await query(deleteQuery, [id, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Review not found or you do not have permission to delete it'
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
