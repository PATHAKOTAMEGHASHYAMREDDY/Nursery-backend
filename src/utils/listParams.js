/** Safe page and limit values from the query string */
export const parsePaging = (queryParams, defaultLimit = 20, maxLimit = 200) => {
  const page = Math.max(1, parseInt(queryParams.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(queryParams.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
};

const toNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

/** Average of the reviews customers are allowed to see */
const VISIBLE_RATING = `(
  SELECT COALESCE(AVG(fr.rating), 0) FROM reviews fr
  WHERE fr.product_id = p.id AND fr.is_approved = true AND fr.is_visible = true
)`;

/**
 * Build the product filters shared by the product list and the category page.
 * Adds values to `params` and returns the extra WHERE text.
 */
export const buildProductFilters = (queryParams, params) => {
  let where = '';
  const add = (value, sql) => {
    params.push(value);
    where += ` AND ${sql(`$${params.length}`)}`;
  };

  if (queryParams.search) {
    add(`%${queryParams.search}%`, (n) => `(p.name ILIKE ${n} OR p.description ILIKE ${n})`);
  }

  let min = toNumber(queryParams.minPrice);
  let max = toNumber(queryParams.maxPrice);
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  if (min !== null) add(min, (n) => `p.sale_price >= ${n}`);
  if (max !== null) add(max, (n) => `p.sale_price <= ${n}`);

  const rating = toNumber(queryParams.minRating);
  if (rating) add(rating, (n) => `${VISIBLE_RATING} >= ${n}`);

  if (queryParams.inStock === 'true') where += ' AND p.stock_quantity > 0';
  if (queryParams.featured === 'true') where += ' AND p.is_featured = true';

  return where;
};

export const productOrderBy = (sortBy, sortOrder) => {
  const columns = {
    createdAt: 'p.created_at',
    name: 'p.name',
    price: 'p.sale_price',
    rating: 'average_rating',
  };
  const direction = String(sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  // p.id keeps the order steady between pages when values are equal
  return ` ORDER BY ${columns[sortBy] || 'p.created_at'} ${direction}, p.id`;
};
