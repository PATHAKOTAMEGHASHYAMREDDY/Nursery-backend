import express from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import pool from '../../config/database.js';
import { config } from '../../config/env.js';
import crypto from 'crypto';

const router = express.Router();

// Configure S3 client for Neon Object Storage
const s3Client = new S3Client({
  endpoint: config.storage.endpoint,
  region: config.storage.region,
  credentials: {
    accessKeyId: config.storage.accessKeyId,
    secretAccessKey: config.storage.secretAccessKey,
  },
  forcePathStyle: true,
});

const BUCKET_NAME = config.storage.bucket;

// Configure multer for file upload
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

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
      error: error.message,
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
      error: error.message,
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

    // Upload image to S3
    const fileExtension = file.originalname.split('.').pop();
    const fileName = `banners/${crypto.randomUUID()}.${fileExtension}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: fileName,
        Body: file.buffer,
        ContentType: file.mimetype,
      })
    );

    const imageUrl = `${config.storage.endpoint}/${BUCKET_NAME}/${fileName}`;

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
      error: error.message,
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

    let imageUrl = existingBanner.rows[0].image_url;

    // If new image uploaded
    if (file) {
      // Delete old image from S3 if it's not the default one
      if (imageUrl && !imageUrl.includes('/Nursery-Background.jpeg')) {
        const oldFileName = imageUrl.split('/').slice(-2).join('/');
        try {
          await s3Client.send(
            new DeleteObjectCommand({
              Bucket: BUCKET_NAME,
              Key: oldFileName,
            })
          );
        } catch (deleteError) {
          console.error('Error deleting old image:', deleteError);
        }
      }

      // Upload new image
      const fileExtension = file.originalname.split('.').pop();
      const fileName = `banners/${crypto.randomUUID()}.${fileExtension}`;

      await s3Client.send(
        new PutObjectCommand({
          Bucket: BUCKET_NAME,
          Key: fileName,
          Body: file.buffer,
          ContentType: file.mimetype,
        })
      );

      imageUrl = `${config.storage.endpoint}/${BUCKET_NAME}/${fileName}`;
    }

    // Update banner
    const result = await pool.query(
      `UPDATE banners
       SET title = COALESCE($1, title),
           subtitle = COALESCE($2, subtitle),
           image_url = COALESCE($3, image_url),
           display_order = COALESCE($4, display_order),
           is_active = COALESCE($5, is_active),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        title || null,
        subtitle || null,
        imageUrl,
        display_order !== undefined ? display_order : null,
        is_active !== undefined ? is_active : null,
        id,
      ]
    );

    res.json({
      success: true,
      message: 'Banner updated successfully',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Update banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update banner',
      error: error.message,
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

    // Delete image from S3 if not default
    const imageUrl = banner.rows[0].image_url;
    if (imageUrl && !imageUrl.includes('/Nursery-Background.jpeg')) {
      const fileName = imageUrl.split('/').slice(-2).join('/');
      try {
        await s3Client.send(
          new DeleteObjectCommand({
            Bucket: BUCKET_NAME,
            Key: fileName,
          })
        );
      } catch (deleteError) {
        console.error('Error deleting image:', deleteError);
      }
    }

    // Delete banner record
    await pool.query('DELETE FROM banners WHERE id = $1', [id]);

    res.json({
      success: true,
      message: 'Banner deleted successfully',
    });
  } catch (error) {
    console.error('Delete banner error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete banner',
      error: error.message,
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
      error: error.message,
    });
  }
});

export default router;
