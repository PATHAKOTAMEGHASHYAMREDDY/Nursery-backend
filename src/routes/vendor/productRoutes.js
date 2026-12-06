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
const uploadToStorage = async (file, folder = 'products') => {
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
 * Get all products for vendor
 * GET /api/v1/vendor/products
 */
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, category, status } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT 
        p.id,
        p.name,
        p.slug,
        p.category_id,
        p.description,
        p.mrp,
        p.sale_price,
        p.stock_quantity,
        p.weight_kg,
        p.height_cm,
        p.bag_size,
        p.plant_care,
        p.is_featured,
        p.is_active,
        p.views_count,
        p.sales_count,
        p.created_at,
        p.updated_at,
        c.name as category_name,
        (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as main_image,
        (SELECT COUNT(*) FROM product_images WHERE product_id = p.id) as image_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    if (search) {
      queryText += ` AND (p.name ILIKE $${paramIndex} OR p.description ILIKE $${paramIndex})`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    if (category) {
      queryText += ` AND p.category_id = $${paramIndex}`;
      queryParams.push(category);
      paramIndex++;
    }

    if (status) {
      queryText += ` AND p.is_active = $${paramIndex}`;
      queryParams.push(status === 'active');
      paramIndex++;
    }

    queryText += ` ORDER BY p.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    // Get total count
    let countQuery = 'SELECT COUNT(*) FROM products p WHERE 1=1';
    const countParams = [];
    let countParamIndex = 1;

    if (search) {
      countQuery += ` AND (p.name ILIKE $${countParamIndex} OR p.description ILIKE $${countParamIndex})`;
      countParams.push(`%${search}%`);
      countParamIndex++;
    }

    if (category) {
      countQuery += ` AND p.category_id = $${countParamIndex}`;
      countParams.push(category);
      countParamIndex++;
    }

    if (status) {
      countQuery += ` AND p.is_active = $${countParamIndex}`;
      countParams.push(status === 'active');
    }

    const [productsResult, countResult] = await Promise.all([
      query(queryText, queryParams),
      query(countQuery, countParams)
    ]);

    const total = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      products: productsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: totalPages
      }
    });
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products'
    });
  }
});

/**
 * Get single product
 * GET /api/v1/vendor/products/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const productQuery = `
      SELECT p.*, c.name as category_name
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.id = $1
    `;

    const imagesQuery = `
      SELECT * FROM product_images 
      WHERE product_id = $1 
      ORDER BY display_order
    `;

    const [productResult, imagesResult] = await Promise.all([
      query(productQuery, [id]),
      query(imagesQuery, [id])
    ]);

    if (productResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const product = productResult.rows[0];
    product.images = imagesResult.rows;

    res.json({
      success: true,
      product
    });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product'
    });
  }
});

/**
 * Create new product with images
 * POST /api/v1/vendor/products
 */
router.post('/', upload.array('images', 5), async (req, res) => {
  try {
    const {
      name,
      description,
      slug,
      category_id,
      mrp,
      sale_price,
      stock_quantity,
      weight_kg,
      height_cm,
      bag_size,
      plant_care,
      is_featured,
      is_active
    } = req.body;

    console.log('Create product request:', { 
      name, 
      slug, 
      category_id, 
      mrp, 
      sale_price,
      hasFiles: req.files?.length 
    });

    // Validate required fields
    if (!name || !slug || !category_id || !mrp || !sale_price) {
      return res.status(400).json({
        success: false,
        message: 'Name, slug, category, MRP, and sale price are required'
      });
    }

    // Validate prices
    const mrpNum = parseFloat(mrp);
    const salePriceNum = parseFloat(sale_price);
    
    if (salePriceNum > mrpNum) {
      return res.status(400).json({
        success: false,
        message: 'Sale price cannot be greater than MRP'
      });
    }

    // Check if slug exists
    const slugCheck = await query('SELECT id FROM products WHERE slug = $1', [slug]);
    if (slugCheck.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Product with this slug already exists'
      });
    }

    // Insert product (without vendor_id)
    const insertQuery = `
      INSERT INTO products (
        name, description, slug, category_id,
        mrp, sale_price, stock_quantity,
        weight_kg, height_cm, bag_size, plant_care,
        is_featured, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `;

    const result = await query(insertQuery, [
      name,
      description || null,
      slug,
      category_id,
      mrpNum,
      salePriceNum,
      stock_quantity || 0,
      weight_kg || null,
      height_cm || null,
      bag_size || null,
      plant_care || null,
      is_featured === 'true' || is_featured === true,
      is_active !== undefined ? (is_active === 'true' || is_active === true) : true
    ]);

    const product = result.rows[0];

    // Upload images if provided
    if (req.files && req.files.length > 0) {
      for (let i = 0; i < req.files.length; i++) {
        const file = req.files[i];
        try {
          const imageUrl = await uploadToStorage(file, 'products');
          
          const insertImageQuery = `
            INSERT INTO product_images (product_id, image_url, display_order)
            VALUES ($1, $2, $3)
          `;
          
          await query(insertImageQuery, [product.id, imageUrl, i]);
        } catch (uploadError) {
          console.error('Image upload error:', uploadError);
          // Continue with other images
        }
      }
    }

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      product
    });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create product'
    });
  }
});

/**
 * Update product with optional new images
 * PUT /api/v1/vendor/products/:id
 */
router.put('/:id', upload.array('images', 5), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      description,
      slug,
      category_id,
      mrp,
      sale_price,
      stock_quantity,
      weight_kg,
      height_cm,
      bag_size,
      plant_care,
      is_featured,
      is_active
    } = req.body;

    // Check if product exists
    const existsCheck = await query('SELECT id FROM products WHERE id = $1', [id]);
    if (existsCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Check if slug is taken
    if (slug) {
      const slugCheck = await query(
        'SELECT id FROM products WHERE slug = $1 AND id != $2',
        [slug, id]
      );
      if (slugCheck.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Slug already in use'
        });
      }
    }

    // Validate prices if provided
    if (mrp && sale_price) {
      const mrpNum = parseFloat(mrp);
      const salePriceNum = parseFloat(sale_price);
      
      if (salePriceNum > mrpNum) {
        return res.status(400).json({
          success: false,
          message: 'Sale price cannot be greater than MRP'
        });
      }
    }

    const updateQuery = `
      UPDATE products
      SET 
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        slug = COALESCE($3, slug),
        category_id = COALESCE($4, category_id),
        mrp = COALESCE($5, mrp),
        sale_price = COALESCE($6, sale_price),
        stock_quantity = COALESCE($7, stock_quantity),
        weight_kg = COALESCE($8, weight_kg),
        height_cm = COALESCE($9, height_cm),
        bag_size = COALESCE($10, bag_size),
        plant_care = COALESCE($11, plant_care),
        is_featured = COALESCE($12, is_featured),
        is_active = COALESCE($13, is_active),
        updated_at = NOW()
      WHERE id = $14
      RETURNING *
    `;

    const result = await query(updateQuery, [
      name || null,
      description || null,
      slug || null,
      category_id || null,
      mrp ? parseFloat(mrp) : null,
      sale_price ? parseFloat(sale_price) : null,
      stock_quantity !== undefined ? parseInt(stock_quantity) : null,
      weight_kg ? parseFloat(weight_kg) : null,
      height_cm ? parseInt(height_cm) : null,
      bag_size || null,
      plant_care || null,
      is_featured !== undefined ? (is_featured === 'true' || is_featured === true) : null,
      is_active !== undefined ? (is_active === 'true' || is_active === true) : null,
      id
    ]);

    // Upload new images if provided
    if (req.files && req.files.length > 0) {
      // Get current max display order
      const maxOrderQuery = 'SELECT COALESCE(MAX(display_order), -1) as max_order FROM product_images WHERE product_id = $1';
      const maxOrderResult = await query(maxOrderQuery, [id]);
      let displayOrder = maxOrderResult.rows[0].max_order + 1;

      for (const file of req.files) {
        try {
          const imageUrl = await uploadToStorage(file, 'products');
          
          const insertImageQuery = `
            INSERT INTO product_images (product_id, image_url, display_order)
            VALUES ($1, $2, $3)
          `;
          
          await query(insertImageQuery, [id, imageUrl, displayOrder]);
          displayOrder++;
        } catch (uploadError) {
          console.error('Image upload error:', uploadError);
          // Continue with other images
        }
      }
    }

    res.json({
      success: true,
      message: 'Product updated successfully',
      product: result.rows[0]
    });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update product'
    });
  }
});

/**
 * Delete product
 * DELETE /api/v1/vendor/products/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Delete product (cascades to images)
    const deleteQuery = 'DELETE FROM products WHERE id = $1 RETURNING *';
    const result = await query(deleteQuery, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    res.json({
      success: true,
      message: 'Product deleted successfully'
    });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete product'
    });
  }
});

/**
 * Upload product image (single image add)
 * POST /api/v1/vendor/products/:id/images
 */
router.post('/:id/images', upload.single('image'), async (req, res) => {
  try {
    const { id } = req.params;
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'No image file provided'
      });
    }

    // Check if product exists
    const productCheck = await query('SELECT id FROM products WHERE id = $1', [id]);
    if (productCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Upload to storage
    const imageUrl = await uploadToStorage(file, 'products');

    // Get next display order
    const orderQuery = 'SELECT COALESCE(MAX(display_order), -1) + 1 as next_order FROM product_images WHERE product_id = $1';
    const orderResult = await query(orderQuery, [id]);
    const displayOrder = orderResult.rows[0].next_order;

    // Insert image record
    const insertQuery = `
      INSERT INTO product_images (product_id, image_url, display_order)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const result = await query(insertQuery, [id, imageUrl, displayOrder]);

    res.status(201).json({
      success: true,
      message: 'Image uploaded successfully',
      image: result.rows[0]
    });
  } catch (error) {
    console.error('Upload image error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload image'
    });
  }
});

/**
 * Delete product image
 * DELETE /api/v1/vendor/products/:id/images/:imageId
 */
router.delete('/:id/images/:imageId', async (req, res) => {
  try {
    const { id, imageId } = req.params;

    // Get image URL (fix: use 'id' instead of 'image_id')
    const imageQuery = 'SELECT image_url FROM product_images WHERE id = $1 AND product_id = $2';
    const imageResult = await query(imageQuery, [imageId, id]);

    if (imageResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Image not found'
      });
    }

    // Delete from database (fix: use 'id' instead of 'image_id')
    const deleteQuery = 'DELETE FROM product_images WHERE id = $1';
    await query(deleteQuery, [imageId]);

    // TODO: Delete from S3 storage
    // const imageUrl = imageResult.rows[0].image_url;
    // await deleteFromStorage(imageUrl);

    res.json({
      success: true,
      message: 'Image deleted successfully'
    });
  } catch (error) {
    console.error('Delete image error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete image'
    });
  }
});

export default router;
