import express from 'express';
import pool from '../../config/database.js';
import { removeImage, upload, uploadImage } from '../../utils/imageUpload.js';

const router = express.Router();

/**
 * Get all banners
 * GET /api/v1/vendor/banners
 */
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM banners ORDER BY display_order ASC, created_at DESC`
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error('Get banners error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch banners',
    });
  }
});

/**
 * Get single banner
 * GET /api/v1/vendor/banners/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query('SELECT * FROM banners WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Get banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch banner',
    });
  }
});

/**
 * Create new banner
 * POST /api/v1/vendor/banners
 */
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const { title, subtitle, display_order, is_active } = req.body;
    const file = req.file;

    if (!title) {
      return res.status(400).json({
        success: false,
        message: 'Title is required',
      });
    }

    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'Image file is required',
      });
    }

    const imageUrl = await uploadImage(file, 'banners');

    // Insert banner record
    const result = await pool.query(
      `INSERT INTO banners (title, subtitle, image_url, display_order, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        title,
        subtitle || null,
        imageUrl,
        display_order || 0,
        is_active !== undefined ? is_active : true,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Banner created successfully',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Create banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create banner',
    });
  }
});

/**
 * Update banner
 * PUT /api/v1/vendor/banners/:id
 */
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const { id } = req.params;
    const { title, subtitle, display_order, is_active } = req.body;
    const file = req.file;

    // Check if banner exists
    const existingBanner = await pool.query('SELECT * FROM banners WHERE id = $1', [id]);

    if (existingBanner.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    const oldImageUrl = existingBanner.rows[0].image_url;
    const imageUrl = file ? await uploadImage(file, 'banners') : oldImageUrl;

    // Update banner
    const result = await pool.query(
      `UPDATE banners
       SET title = COALESCE($1, title),
           subtitle = $2,
           image_url = COALESCE($3, image_url),
           display_order = COALESCE($4, display_order),
           is_active = COALESCE($5, is_active),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        title || null,
        subtitle !== undefined ? subtitle || null : existingBanner.rows[0].subtitle,
        imageUrl,
        display_order !== undefined && display_order !== '' ? display_order : null,
        is_active !== undefined ? is_active : null,
        id,
      ]
    );

    res.json({
      success: true,
      message: 'Banner updated successfully',
      data: result.rows[0],
    });

    // Delete the old picture only after the new one is saved
    if (imageUrl !== oldImageUrl) removeImage(oldImageUrl);
  } catch (error) {
    console.error('Update banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update banner',
    });
  }
});

/**
 * Delete banner
 * DELETE /api/v1/vendor/banners/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Get banner to delete image
    const banner = await pool.query('SELECT * FROM banners WHERE id = $1', [id]);

    if (banner.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    // Delete banner record
    await pool.query('DELETE FROM banners WHERE id = $1', [id]);

    res.json({
      success: true,
      message: 'Banner deleted successfully',
    });

    removeImage(banner.rows[0].image_url);
  } catch (error) {
    console.error('Delete banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete banner',
    });
  }
});

/**
 * Toggle banner active status
 * PATCH /api/v1/vendor/banners/:id/toggle
 */
router.patch('/:id/toggle', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `UPDATE banners
       SET is_active = NOT is_active,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    res.json({
      success: true,
      message: 'Banner status updated',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Toggle banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to toggle banner status',
    });
  }
});

export default router;
