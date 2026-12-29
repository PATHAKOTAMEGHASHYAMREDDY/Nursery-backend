import express from 'express';
import { query } from '../config/database.js';
import { buildProductFilters, parsePaging, productOrderBy } from '../utils/listParams.js';

const router = express.Router();

/**
 * Get all products (public with filters)
 * GET /api/v1/products
 */
router.get('/', async (req, res) => {
  try {
    const { category, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const { page, limit, offset } = parsePaging(req.query, 12);

    // The same filters are used for the list and for the total count
    const params = [];
    let where = ' WHERE p.is_active = true';
    if (category) {
      params.push(category);
      where += ` AND c.slug = $${params.length}`;
    }
    where += buildProductFilters(req.query, params);

    // Base query with joins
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
        COALESCE(
          (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1),
          NULL
        ) as image_url,
        COALESCE(AVG(r.rating), 0) as average_rating,
        COUNT(DISTINCT r.id) as review_count
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN reviews r ON p.id = r.product_id AND r.is_approved = true AND r.is_visible = true
      ${where}
      GROUP BY p.id, c.id, c.name, c.slug
      ${productOrderBy(sortBy, sortOrder)}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const countQuery = `
      SELECT COUNT(*) as total
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      ${where}
    `;

    const [result, countResult] = await Promise.all([
      query(productQuery, [...params, limit, offset]),
      query(countQuery, params)
    ]);
    const total = parseInt(countResult.rows[0].total);

    res.json({
      success: true,
      products: result.rows,
      pagination: {
        currentPage: page,
        limit,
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
    const { limit } = parsePaging(req.query, 4, 24);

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
        p.mrp,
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
        p.height_cm,
        p.bag_size,
        p.plant_care,
        p.is_featured,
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
