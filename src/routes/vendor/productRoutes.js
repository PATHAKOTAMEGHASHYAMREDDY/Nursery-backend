import express from 'express';
import { query } from '../../config/database.js';
import { removeImage, upload, uploadImage } from '../../utils/imageUpload.js';
import { parsePaging } from '../../utils/listParams.js';
import { recordStockChanges } from '../../utils/orderHelpers.js';

const router = express.Router();

/** Empty text becomes null, missing fields stay undefined */
const textValue = (value) => (value === undefined ? undefined : String(value ?? '').trim() || null);
const isTrue = (value) => value === 'true' || value === true;

/** Returns a message if a number field is not valid */
const findNumberProblem = ({ mrp, sale_price, stock_quantity, weight_kg, height_cm }) => {
  const isSet = (value) => value !== undefined && value !== null && value !== '';
  if (isSet(mrp) && !(Number(mrp) > 0)) return 'MRP must be more than 0';
  if (isSet(sale_price) && !(Number(sale_price) > 0)) return 'Sale price must be more than 0';
  if (isSet(stock_quantity) && !(Number.isInteger(Number(stock_quantity)) && Number(stock_quantity) >= 0)) {
    return 'Stock quantity must be a whole number, 0 or more';
  }
  if (isSet(weight_kg) && !(Number(weight_kg) > 0)) return 'Weight must be more than 0';
  if (isSet(height_cm) && !(Number(height_cm) > 0)) return 'Height must be more than 0';
  return null;
};

/** Upload the images one by one. Returns the names of the files that failed. */
const saveProductImages = async (productId, files, firstOrder) => {
  const failed = [];
  let displayOrder = firstOrder;
  for (const file of files || []) {
    try {
      const imageUrl = await uploadImage(file, 'products');
      await query(
        'INSERT INTO product_images (product_id, image_url, display_order) VALUES ($1, $2, $3)',
        [productId, imageUrl, displayOrder]
      );
      displayOrder++;
    } catch (uploadError) {
      console.error('Image upload error:', uploadError);
      failed.push(file.originalname);
    }
  }
  return failed;
};

const withImageResult = (message, failed) =>
  failed.length === 0
    ? { message }
    : { message: `${message}, but these images could not be uploaded: ${failed.join(', ')}`, failed_images: failed };

/**
 * Delete stored image files that nothing uses any more.
 * Old orders keep showing the product picture, so those files stay.
 */
const removeUnusedImages = async (imageUrls) => {
  for (const imageUrl of imageUrls) {
    const used = await query(
      `SELECT 1 FROM order_items WHERE product_image_url = $1
       UNION ALL SELECT 1 FROM product_images WHERE image_url = $1
       LIMIT 1`,
      [imageUrl]
    );
    if (used.rows.length === 0) await removeImage(imageUrl);
  }
};

/**
 * Get all products for vendor
 * GET /api/v1/vendor/products
 */
router.get('/', async (req, res) => {
  try {
    const { search, category, status } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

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
    queryParams.push(limit, offset);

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
        page,
        limit,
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

    // Validate required fields
    if (!name || !slug || !category_id || !mrp || !sale_price) {
      return res.status(400).json({
        success: false,
        message: 'Name, slug, category, MRP, and sale price are required'
      });
    }

    const problem = findNumberProblem(req.body);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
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

    // Insert product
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

    // Remember who added it. The column is added in migration 017.
    try {
      await query('UPDATE products SET vendor_id = $1 WHERE id = $2', [req.user.id, product.id]);
    } catch (vendorError) {
      console.warn('vendor_id not saved:', vendorError.message);
    }

    const failedImages = await saveProductImages(product.id, req.files, 0);

    res.status(201).json({
      success: true,
      ...withImageResult('Product created successfully', failedImages),
      product
    });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create product'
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
    const existsCheck = await query('SELECT * FROM products WHERE id = $1', [id]);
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

    const problem = findNumberProblem(req.body);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }

    // Compare with the saved price when only one of the two is sent
    const saved = existsCheck.rows[0];
    if (parseFloat(sale_price || saved.sale_price) > parseFloat(mrp || saved.mrp)) {
      return res.status(400).json({
        success: false,
        message: 'Sale price cannot be greater than MRP'
      });
    }

    // Fields that were sent are saved, also when they are empty. The rest stay as they are.
    const keepOr = (value, savedValue) => (value === undefined ? savedValue : value);
    const optionalNumber = (value, savedValue) =>
      value === undefined ? savedValue : Number(value) || null;

    const result = await query(
      `UPDATE products
       SET name = $1,
           description = $2,
           slug = $3,
           category_id = $4,
           mrp = $5,
           sale_price = $6,
           stock_quantity = COALESCE($7, stock_quantity),
           weight_kg = $8,
           height_cm = $9,
           bag_size = $10,
           plant_care = $11,
           is_featured = $12,
           is_active = $13,
           updated_at = NOW()
       WHERE id = $14
       RETURNING *`,
      [
        name || saved.name,
        keepOr(textValue(description), saved.description),
        slug || saved.slug,
        category_id || saved.category_id,
        parseFloat(mrp || saved.mrp),
        parseFloat(sale_price || saved.sale_price),
        stock_quantity !== undefined && stock_quantity !== '' ? parseInt(stock_quantity, 10) : null,
        optionalNumber(weight_kg, saved.weight_kg),
        height_cm === undefined ? saved.height_cm : Math.round(Number(height_cm)) || null,
        keepOr(textValue(bag_size), saved.bag_size),
        keepOr(textValue(plant_care), saved.plant_care),
        is_featured !== undefined ? isTrue(is_featured) : saved.is_featured,
        is_active !== undefined ? isTrue(is_active) : saved.is_active,
        id
      ]
    );

    // Add new images after the ones that are already there
    const maxOrderResult = await query(
      'SELECT COALESCE(MAX(display_order), -1) as max_order FROM product_images WHERE product_id = $1',
      [id]
    );
    const failedImages = await saveProductImages(id, req.files, maxOrderResult.rows[0].max_order + 1);

    res.json({
      success: true,
      ...withImageResult('Product updated successfully', failedImages),
      product: result.rows[0]
    });

    recordStockChanges([{
      productId: id,
      productName: result.rows[0].name,
      type: 'adjustment',
      previousStock: saved.stock_quantity,
      newStock: result.rows[0].stock_quantity,
      notes: 'Changed on the product page'
    }], req.user.id);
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

    const images = await query('SELECT image_url FROM product_images WHERE product_id = $1', [id]);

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

    removeUnusedImages(images.rows.map((image) => image.image_url)).catch((error) =>
      console.error('Image cleanup error:', error.message)
    );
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
    const imageUrl = await uploadImage(file, 'products');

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

    res.json({
      success: true,
      message: 'Image deleted successfully'
    });

    removeUnusedImages([imageResult.rows[0].image_url]).catch((error) =>
      console.error('Image cleanup error:', error.message)
    );
  } catch (error) {
    console.error('Delete image error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete image'
    });
  }
});

export default router;
