import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

/**
 * Get all products (public with filters)
 * GET /api/v1/products
 */
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      category,
      search,
      minPrice,
      maxPrice,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      inStock
    } = req.query;

    const offset = (page - 1) * limit;
    const params = [];
    let paramIndex = 1;

    // Base query with joins
    let productQuery = `
      SELECT 
        p.id,
        p.name,
        p.slug,
        p.description,
        p.mrp::numeric as mrp,
        p.sale_price::numeric as sale_price,
        p.mrp::numeric as price,
        p.mrp::numeric as original_price,
        p.stock_quantity,
        p.weight_kg,
        p.is_active,
        p.created_at,
        p.updated_at,
        c.id as category_id,
        c.name as category_name,
        c.slug as category_slug,
        CASE 
          WHEN p.sale_price IS NOT NULL AND p.sale_price < p.mrp 
          THEN ROUND(((p.mrp - p.sale_price) / p.mrp) * 100) 
          ELSE 0 
        END as discount_percentage,
        COALESCE(
          (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1),
          NULL
        ) as image_url,
        COALESCE(AVG(r.rating), 0) as average_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id AND r.is_approved = true AND r.is_visible = true
      WHERE p.is_active = true
    `;

    // Category filter
    if (category) {
      params.push(category);
      productQuery += ` AND c.slug = $${paramIndex++}`;
    }

    // Search filter
    if (search) {
      params.push(`%${search}%`);
      productQuery += ` AND (p.name ILIKE $${paramIndex++} OR p.description ILIKE $${paramIndex - 1})`;
    }

    // Price filters
    if (minPrice) {
      params.push(parseFloat(minPrice));
      productQuery += ` AND p.sale_price >= $${paramIndex++}`;
    }

    if (maxPrice) {
      params.push(parseFloat(maxPrice));
      productQuery += ` AND p.sale_price <= $${paramIndex++}`;
    }

    // Stock filter
    if (inStock === 'true') {
      productQuery += ` AND p.stock_quantity > 0`;
    }

    // Group by for aggregations
    productQuery += `
      GROUP BY p.id, c.id, c.name, c.slug
    `;

    // Sorting
    const sortColumns = {
      createdAt: 'p.created_at',
      name: 'p.name',
      price: 'p.sale_price',
      rating: 'average_rating'
    };

    const sortColumn = sortColumns[sortBy] || 'p.created_at';
    const order = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    productQuery += ` ORDER BY ${sortColumn} ${order}`;

    // Pagination
    params.push(limit, offset);
    productQuery += ` LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;

    // Execute query
    const result = await query(productQuery, params);

    // Get total count
    let countQuery = `
      SELECT COUNT(DISTINCT p.id) as total
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.is_active = true
    `;

    const countParams = [];
    let countParamIndex = 1;

    if (category) {
      countParams.push(category);
      countQuery += ` AND c.slug = $${countParamIndex++}`;
    }

    if (search) {
      countParams.push(`%${search}%`);
      countQuery += ` AND (p.name ILIKE $${countParamIndex++} OR p.description ILIKE $${countParamIndex - 1})`;
    }

    if (minPrice) {
      countParams.push(parseFloat(minPrice));
      countQuery += ` AND p.sale_price >= $${countParamIndex++}`;
    }

    if (maxPrice) {
      countParams.push(parseFloat(maxPrice));
      countQuery += ` AND p.sale_price <= $${countParamIndex++}`;
    }

    if (inStock === 'true') {
      countQuery += ` AND p.stock_quantity > 0`;
    }

    const countResult = await query(countQuery, countParams);
    const total = parseInt(countResult.rows[0].total);

    res.json({
      success: true,
      products: result.rows,
      pagination: {
        currentPage: parseInt(page),
        limit: parseInt(limit),
        totalItems: total,
        totalPages: Math.ceil(total / limit)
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
 * Get related products by product ID
 * GET /api/v1/products/:productId/related
 */
router.get('/:productId/related', async (req, res) => {
  try {
    const { productId } = req.params;
    const { limit = 4 } = req.query;

    // Get the category of the current product
    const categoryQuery = `
      SELECT category_id FROM products WHERE id = $1
    `;
    const categoryResult = await query(categoryQuery, [productId]);

    if (categoryResult.rows.length === 0) {
      return res.json({
        success: true,
        products: []
      });
    }

    const categoryId = categoryResult.rows[0].category_id;

    // Get related products from the same category
    const relatedQuery = `
      SELECT 
        p.id,
        p.name,
        p.slug,
        p.description,
        p.mrp as price,
        p.mrp as original_price,
        p.sale_price,
        p.stock_quantity,
        p.weight_kg,
        p.is_active,
        c.id as category_id,
        c.name as category_name,
        c.slug as category_slug,
        ROUND(((p.mrp - p.sale_price) / p.mrp) * 100) as discount_percentage,
        COALESCE(
          (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1),
          NULL
        ) as image_url,
        COALESCE(AVG(r.rating), 0) as average_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id AND r.is_approved = true AND r.is_visible = true
      WHERE p.category_id = $1 
        AND p.id != $2 
        AND p.is_active = true
      GROUP BY p.id, c.id, c.name, c.slug
      ORDER BY RANDOM()
      LIMIT $3
    `;

    const result = await query(relatedQuery, [categoryId, productId, limit]);

    res.json({
      success: true,
      products: result.rows
    });
  } catch (error) {
    console.error('Get related products error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch related products'
    });
  }
});

/**
 * Get single product by slug (public)
 * GET /api/v1/products/:slug
 */
router.get('/:slug', async (req, res) => {
  try {
    const { slug } = req.params;

    // Get product details
    const productQuery = `
      SELECT 
        p.id,
        p.name,
        p.slug,
        p.description,
        p.mrp::numeric as mrp,
        p.sale_price::numeric as sale_price,
        p.mrp::numeric as price,
        p.mrp::numeric as original_price,
        p.stock_quantity,
        p.weight_kg,
        p.is_active,
        p.created_at,
        p.updated_at,
        c.id as category_id,
        c.name as category_name,
        c.slug as category_slug,
        CASE 
          WHEN p.sale_price IS NOT NULL AND p.sale_price < p.mrp 
          THEN ROUND(((p.mrp - p.sale_price) / p.mrp) * 100) 
          ELSE 0 
        END as discount_percentage,
        COALESCE(AVG(r.rating), 0) as average_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id AND r.is_approved = true AND r.is_visible = true
      WHERE p.slug = $1 AND p.is_active = true
      GROUP BY p.id, c.id, c.name, c.slug
    `;

    const productResult = await query(productQuery, [slug]);

    if (productResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const product = productResult.rows[0];

    // Get product images
    const imagesQuery = `
      SELECT id, image_url, display_order
      FROM product_images
      WHERE product_id = $1
      ORDER BY display_order ASC
    `;

    const imagesResult = await query(imagesQuery, [product.id]);
    product.images = imagesResult.rows;

    res.json({
      success: true,
      product: product
    });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product'
    });
  }
});

export default router;
