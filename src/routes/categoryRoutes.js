import express from 'express';
import { query } from '../config/database.js';
import { buildProductFilters, parsePaging, productOrderBy } from '../utils/listParams.js';

const router = express.Router();

/**
 * Get all categories (public)
 * GET /api/v1/categories
 */
router.get('/', async (req, res) => {
  try {
    const { includeCount } = req.query;

    let categoryQuery = `
      SELECT 
        c.id,
        c.name,
        c.slug,
        c.description,
        c.image_url,
        c.is_active,
        c.created_at,
        c.updated_at
    `;

    if (includeCount === 'true') {
      categoryQuery += `,
        (SELECT COUNT(*)::int FROM products p WHERE p.category_id = c.id AND p.is_active = true) as product_count
      `;
    }

    categoryQuery += `
      FROM categories c
      WHERE c.is_active = true
      ORDER BY c.name ASC
    `;

    const result = await query(categoryQuery);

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
 * Get single category by slug (public)
 * GET /api/v1/categories/:slug
 */
router.get('/:slug', async (req, res) => {
  try {
    const { slug } = req.params;

    const categoryQuery = `
      SELECT 
        c.id,
        c.name,
        c.slug,
        c.description,
        c.image_url,
        c.is_active,
        c.created_at,
        c.updated_at,
        (SELECT COUNT(*)::int FROM products p WHERE p.category_id = c.id AND p.is_active = true) as product_count
      FROM categories c
      WHERE c.slug = $1 AND c.is_active = true
    `;

    const result = await query(categoryQuery, [slug]);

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
 * Get products by category slug
 * GET /api/v1/categories/:slug/products
 */
router.get('/:slug/products', async (req, res) => {
  try {
    const { slug } = req.params;
    const { sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const { page, limit, offset } = parsePaging(req.query, 12);

    // Get category first
    const categoryResult = await query(
      'SELECT id FROM categories WHERE slug = $1 AND is_active = true',
      [slug]
    );

    if (categoryResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    const categoryId = categoryResult.rows[0].id;

    // The same filters are used for the list and for the total count
    const params = [categoryId];
    const where = `WHERE p.category_id = $1 AND p.is_active = true${buildProductFilters(req.query, params)}`;

    const productsQuery = `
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
        p.created_at,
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
      ${where}
      GROUP BY p.id, c.id, c.name, c.slug
      ${productOrderBy(sortBy, sortOrder)}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const countQuery = `SELECT COUNT(*) as total FROM products p ${where}`;

    const [productsResult, countResult] = await Promise.all([
      query(productsQuery, [...params, limit, offset]),
      query(countQuery, params)
    ]);
    const total = parseInt(countResult.rows[0].total);

    res.json({
      success: true,
      products: productsResult.rows,
      pagination: {
        currentPage: page,
        limit,
        totalItems: total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get category products error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products'
    });
  }
});

export default router;
