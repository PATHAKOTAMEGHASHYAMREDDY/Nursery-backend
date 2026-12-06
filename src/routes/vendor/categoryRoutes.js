import express from 'express';
import multer from 'multer';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { query } from '../../config/database.js';
import { config } from '../../config/env.js';

const router = express.Router();

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Configure S3 client for Neon Object Storage
const s3Client = new S3Client({
  region: config.storage.region,
  endpoint: config.storage.endpoint,
  credentials: {
    accessKeyId: config.storage.accessKeyId,
    secretAccessKey: config.storage.secretAccessKey,
  },
  forcePathStyle: config.storage.forcePathStyle,
});

/**
 * Upload image to Neon Object Storage
 */
const uploadToStorage = async (file, folder = 'categories') => {
  const fileName = `${folder}/${Date.now()}-${file.originalname.replace(/\s+/g, '-')}`;
  
  const command = new PutObjectCommand({
    Bucket: config.storage.bucket,
    Key: fileName,
    Body: file.buffer,
    ContentType: file.mimetype,
  });

  await s3Client.send(command);

  // Return path-style URL (for Neon Object Storage)
  const baseUrl = config.storage.endpoint.replace('//', '//');
  return `${baseUrl}/${config.storage.bucket}/${fileName}`;
};

/**
 * Get all categories
 * GET /api/v1/vendor/categories
 */
router.get('/', async (req, res) => {
  try {
    const categoriesQuery = `
      SELECT 
        c.id as category_id,
        c.name,
        c.description,
        c.slug,
        c.image_url,
        c.is_active,
        c.created_at,
        c.updated_at,
        COUNT(p.id) as product_count
      FROM categories c
      LEFT JOIN products p ON c.id = p.category_id
      GROUP BY c.id, c.name, c.description, c.slug, c.image_url, c.is_active, c.created_at, c.updated_at
      ORDER BY c.name ASC
    `;
    
    const result = await query(categoriesQuery);

    res.json({
      success: true,
      categories: result.rows
    });
  } catch (error) {
    console.error('Get categories error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch categories'
    });
  }
});

/**
 * Get single category
 * GET /api/v1/vendor/categories/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const categoryQuery = `
      SELECT 
        c.id as category_id,
        c.name,
        c.description,
        c.slug,
        c.image_url,
        c.is_active,
        c.created_at,
        c.updated_at,
        COUNT(p.id) as product_count
      FROM categories c
      LEFT JOIN products p ON c.id = p.category_id
      WHERE c.id = $1
      GROUP BY c.id, c.name, c.description, c.slug, c.image_url, c.is_active, c.created_at, c.updated_at
    `;
    
    const result = await query(categoryQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    res.json({
      success: true,
      category: result.rows[0]
    });
  } catch (error) {
    console.error('Get category error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch category'
    });
  }
});

/**
 * Create new category
 * POST /api/v1/vendor/categories
 */
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const { name, description, slug, is_active } = req.body;

    console.log('Create category request:', { 
      name, 
      description, 
      slug, 
      is_active,
      hasFile: !!req.file,
      bodyKeys: Object.keys(req.body)
    });

    // Validate input
    if (!name || !slug) {
      return res.status(400).json({
        success: false,
        message: 'Name and slug are required'
      });
    }

    // Check if slug already exists
    const existingQuery = 'SELECT id FROM categories WHERE slug = $1';
    const existing = await query(existingQuery, [slug]);

    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Category with this slug already exists'
      });
    }

    // Upload image if provided
    let imageUrl = null;
    if (req.file) {
      try {
        console.log('Uploading file:', {
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
          size: req.file.size
        });
        imageUrl = await uploadToStorage(req.file, 'categories');
        console.log('Image uploaded successfully:', imageUrl);
      } catch (uploadError) {
        console.error('Image upload error:', uploadError);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload image: ' + uploadError.message
        });
      }
    }

    const insertQuery = `
      INSERT INTO categories (name, description, slug, image_url, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id as category_id, name, description, slug, image_url, is_active, created_at, updated_at
    `;

    const result = await query(insertQuery, [
      name, 
      description || null, 
      slug, 
      imageUrl,
      is_active !== undefined ? (is_active === 'true' || is_active === true) : true
    ]);

    console.log('Category created:', result.rows[0]);

    res.status(201).json({
      success: true,
      message: 'Category created successfully',
      category: result.rows[0]
    });
  } catch (error) {
    console.error('Create category error:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create category',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

/**
 * Update category
 * PUT /api/v1/vendor/categories/:id
 */
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, slug, is_active } = req.body;

    // Check if category exists
    const existingQuery = 'SELECT * FROM categories WHERE id = $1';
    const existing = await query(existingQuery, [id]);

    if (existing.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    const existingCategory = existing.rows[0];

    // Check if slug is taken by another category
    if (slug && slug !== existingCategory.slug) {
      const slugQuery = 'SELECT id FROM categories WHERE slug = $1 AND id != $2';
      const slugCheck = await query(slugQuery, [slug, id]);

      if (slugCheck.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Slug already in use'
        });
      }
    }

    // Upload new image if provided
    let imageUrl = existingCategory.image_url;
    if (req.file) {
      try {
        imageUrl = await uploadToStorage(req.file, 'categories');
        // TODO: Delete old image from storage if exists
      } catch (uploadError) {
        console.error('Image upload error:', uploadError);
        return res.status(500).json({
          success: false,
          message: 'Failed to upload image'
        });
      }
    }

    const updateQuery = `
      UPDATE categories
      SET 
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        slug = COALESCE($3, slug),
        image_url = COALESCE($4, image_url),
        is_active = COALESCE($5, is_active),
        updated_at = NOW()
      WHERE id = $6
      RETURNING id as category_id, name, description, slug, image_url, is_active, created_at, updated_at
    `;

    const result = await query(updateQuery, [
      name || null,
      description || null,
      slug || null,
      imageUrl,
      is_active !== undefined ? is_active : null,
      id
    ]);

    res.json({
      success: true,
      message: 'Category updated successfully',
      category: result.rows[0]
    });
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update category'
    });
  }
});

/**
 * Delete category
 * DELETE /api/v1/vendor/categories/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if category has products
    const productCheckQuery = 'SELECT COUNT(*) as count FROM products WHERE category_id = $1';
    const productCheck = await query(productCheckQuery, [id]);

    if (parseInt(productCheck.rows[0].count) > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete category with existing products'
      });
    }

    const deleteQuery = 'DELETE FROM categories WHERE id = $1 RETURNING *';
    const result = await query(deleteQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    res.json({
      success: true,
      message: 'Category deleted successfully'
    });
  } catch (error) {
    console.error('Delete category error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete category'
    });
  }
});

export default router;
