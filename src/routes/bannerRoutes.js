import express from 'express';
import pool from '../config/database.js';

const router = express.Router();

/**
 * Get active banners for homepage
 * GET /api/v1/banners/active
 */
router.get('/active', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, title, subtitle, image_url, display_order
       FROM banners
       WHERE is_active = true
       ORDER BY display_order ASC, created_at DESC`
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error('Get active banners error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch banners',
    });
  }
});

export default router;
