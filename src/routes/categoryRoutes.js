import express from 'express';
import { query } from '../config/database.js';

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
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = true) as product_count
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
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = true) as product_count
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
    const {
      page = 1,
      limit = 12,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const offset = (page - 1) * limit;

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

    // Get products
    const sortColumns = {
      createdAt: 'p.created_at',
      name: 'p.name',
      price: 'p.sale_price',
      rating: 'average_rating'
    };

    const sortColumn = sortColumns[sortBy] || 'p.created_at';
    const order = sortOrder.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const productsQuery = `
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
      WHERE p.category_id = $1 AND p.is_active = true
      GROUP BY p.id, c.id, c.name, c.slug
      ORDER BY ${sortColumn} ${order}
      LIMIT $2 OFFSET $3
    `;

    const productsResult = await query(productsQuery, [categoryId, limit, offset]);

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM products
      WHERE category_id = $1 AND is_active = true
    `;
    const countResult = await query(countQuery, [categoryId]);
    const total = parseInt(countResult.rows[0].total);

    res.json({
      success: true,
      products: productsResult.rows,
      pagination: {
        currentPage: parseInt(page),
        limit: parseInt(limit),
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
